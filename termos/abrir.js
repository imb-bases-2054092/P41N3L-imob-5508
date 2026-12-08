/* Abre um dos seus apps (termos e gerador de contratos) dentro da janela isolada do sistema.
   - O cadastro de contratos vem do sistema (nunca de planilha externa / Worker).
   - As bibliotecas (PDF, Word, Excel) são as cópias locais da pasta vendor.
   - Para atualizar um app, basta trocar o arquivo .html desta pasta pela versão nova (mesmo nome). */
(function () {
  "use strict";
  var msg = document.getElementById("msg");
  if (window.parent === window) { msg.textContent = "Abra estes documentos pelo sistema Financeiro (tela Contratos ou saída do locatário)."; return; }

  var LOCAL = { "pdf-lib.min.js": "vendor/pdf-lib.min.js", "pdf.min.js": "vendor/pdf.min.js", "mammoth.browser.min.js": "vendor/mammoth.browser.min.js",
    "jszip.min.js": "vendor/jszip.min.js", "xlsx.full.min.js": "../vendor/xlsx-0.18.5.mini.js", "xlsx.mini.min.js": "../vendor/xlsx-0.18.5.mini.js" };

  // Respostas locais para os "downloads" que os apps fazem: cadastro (planilha) e modelos .docx
  function instalarFetch(cadastro, arquivos) {
    var orig = window.fetch ? window.fetch.bind(window) : null;
    window.fetch = function (u, o) {
      var url = String(u && u.url ? u.url : (u == null ? "" : u));
      var h = (o && o.headers) || {};
      var temChave = (typeof h.get === "function") ? h.get("X-App-Key") !== null : Object.prototype.hasOwnProperty.call(h, "X-App-Key");
      var nome = decodeURIComponent(url.split("?")[0].split("#")[0].split("/").pop() || "");
      if (arquivos && arquivos[nome]) return Promise.resolve(new Response(arquivos[nome].slice(0), { status: 200 })); // v25: antes da chave (o formulário interno pede 2 planilhas)
      if (temChave || /workers\.dev/i.test(url) || url === "") return Promise.resolve(new Response(cadastro.slice(0), { status: 200 }));
      if (/^https?:/i.test(url) && url.indexOf(location.origin) !== 0) return Promise.reject(new TypeError("Acesso externo bloqueado pelo sistema."));
      return orig ? orig(u, o) : Promise.reject(new TypeError("fetch indisponível"));
    };
  }

  // avisa o sistema quando o termo (PDF) é baixado — é assim que o termo obrigatório fica "feito"
  function avisarDownload() {
    var orig = HTMLAnchorElement.prototype.click;
    if (orig.__lico) return;
    // v34: guarda os arquivos criados (blob) para o gerador poder entregar os downloads ao sistema
    var blobs = {}, origURL = URL.createObjectURL;
    URL.createObjectURL = function (o) { var u = origURL.apply(URL, arguments); try { if (o instanceof Blob) blobs[u] = o; } catch (e) {} return u; };
    var novo = function () {
      // v34: no gerador, quem baixa é o sistema (Word, Excel e .json saem juntos, sem o navegador bloquear "vários downloads")
      try { var nm0 = this.getAttribute("download"), bl = blobs[this.href];
        if (window.__gerViaPai && nm0 && bl) { bl.arrayBuffer().then(function (buf) { window.parent.postMessage({ tipo: "baixar", nome: nm0, tipoMime: bl.type || "", buf: buf }, "*", [buf]); }); return; } } catch (e) {}
      try { if (this.hasAttribute("download")) window.parent.postMessage({ tipo: "termo-baixado", arquivo: this.getAttribute("download") || "" }, "*"); } catch (e) {}
      // v25: o PDF gerado também vai para o sistema (ex.: salvar o formulário interno na pasta do cadastro)
      try { var nm = this.getAttribute("download") || "", hr = this.href || "";
        if (this.hasAttribute("download") && /^blob:/.test(hr) && /\.pdf$/i.test(nm)) {
          var xr = new XMLHttpRequest(); xr.open("GET", hr); xr.responseType = "arraybuffer";
          xr.onload = function () { try { window.parent.postMessage({ tipo: "termo-arquivo", nome: nm, buf: xr.response }, "*", [xr.response]); } catch (e) {} }; xr.send(); } } catch (e) {}
      return orig.apply(this, arguments);
    };
    novo.__lico = true; HTMLAnchorElement.prototype.click = novo;
  }
  // roda DENTRO da página do app (depois do document.write). Não usa nada de fora desta função.
  function dentroDoApp(P) {
    var gerador = typeof buildDataRow === "function";
    if (gerador) window.__gerViaPai = true;
    function msg(o) { parent.postMessage(o, "*"); }
    window.addEventListener("message", function (e) {
      if (e.source !== parent || !e.data) return;
      var d = e.data;
      if (d.tipo === "aviso") { if (typeof mostrarToast === "function") mostrarToast(d.texto); else alert(d.texto); }
      if (d.tipo === "imp-arquivo" && gerador && window.__impAqui) { window.__impAqui(d); return; } // v36: arquivo escolhido na ficha do contrato
      if (d.tipo !== "acao" || !gerador) return;
      if (d.acao === "rascunho-json") salvarProgresso();
      if (d.acao === "limpar") limparTudo();
      if (d.acao === "word") gerarContratoWord();
      if (d.acao === "salvar") { if (typeof validarAntesDeGerar === "function" && !validarAntesDeGerar()) return; msg({ tipo: "gerador-salvar", linha: buildDataRow(), form: coletarDadosFormulario(), rascunho: P.rasc }); }
      if (d.acao === "rascunho-sistema") { var l = null; try { l = buildDataRow(); } catch (x) {} msg({ tipo: "gerador-rascunho", linha: l, form: coletarDadosFormulario(), rascunho: P.rasc, fechar: !!d.fechar }); }
    });
    function abasGerador(comDados) {
      var cont = document.querySelector(".container"), side = document.getElementById("sidebarRapido"); if (!cont || !side) return;
      var root = document.documentElement; root.classList.add("ger-abas");
      var css = document.createElement("style");
      css.textContent = ".ger-abas .sidebar-rapido{display:none!important}.ger-abas .container,.ger-abas .main{margin-left:auto!important;margin-right:auto!important;max-width:1180px!important}" +
        ".ger-abas .ger-off{display:none!important}.ger-abas .section.collapsed .section-body{display:block!important}.ger-abas .section .toggle-icon{display:none}" +
        ".ger-tabs{position:sticky;top:0;z-index:40;background:#f0f4fb;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 0 8px;margin:-6px 0 10px;border-bottom:1px solid #cfdcf0}" +
        ".ger-tabs .gt{border:1px solid #cfdcf0;background:#fff;border-radius:16px;padding:5px 12px;font:600 13px system-ui,sans-serif;color:#1a2d6b;cursor:pointer;white-space:nowrap}" +
        ".ger-tabs .gt.on{background:#1a2d6b;border-color:#1a2d6b;color:#fff}.ger-tabs .gt.ok{background:#e3f4e6;border-color:#8fcf9c;color:#1e7a34}.ger-tabs .gt.ok.on{background:#1e7a34;border-color:#1e7a34;color:#fff}" +
        ".ger-tabs .gt.ok::after{content:' ✓'}.ger-tabs .gt-tudo{margin-left:auto;background:transparent;border-style:dashed}.ger-tabs .contract-id-bar{margin:0!important;padding:3px 10px!important;border-radius:16px!important}" +
        ".ger-nav{display:flex;justify-content:space-between;gap:8px;margin:4px 0 20px}.ger-nav button{border:1px solid #cfdcf0;background:#fff;border-radius:6px;padding:7px 16px;font:600 13px system-ui,sans-serif;color:#1a2d6b;cursor:pointer}.ger-nav button.pri{background:#1a2d6b;color:#fff;border-color:#1a2d6b}" +
        ".ger-abas .section{margin-bottom:8px!important}.ger-abas .section-body{padding:12px 14px!important}.ger-abas .opcao-btn{padding:6px 12px!important;min-height:0!important}.ger-abas .grid-2,.ger-abas .grid-3,.ger-abas .grid-4{gap:10px!important}" +
        ".ger-abas.ger-tudo .ger-off{display:revert!important}.ger-abas.ger-tudo .ger-nav{display:none}";
      document.head.appendChild(css);
      var bar = document.createElement("div"); bar.className = "ger-tabs";
      var cid = document.getElementById("contractIdBar"); if (cid) bar.appendChild(cid);
      var defs = [{ id: "ger-ini", t: "📥 Importar / buscar", els: [document.getElementById("dropzone_import"), document.querySelector(".busca-cadastro-card")] }];
      [].forEach.call(side.querySelectorAll('.sidebar-item[href^="#sec-"]'), function (it) { var sid = it.getAttribute("data-secao-check") || it.getAttribute("href").slice(1); defs.push({ id: sid, t: (it.querySelector("span") || it).textContent.trim(), item: it, els: [document.getElementById(sid)] }); });
      var atual = "";
      var visiveis = function () { return defs.filter(function (d) { return !d.item || d.item.style.display !== "none"; }); };
      var mostrar = function (id) {
        atual = id;
        defs.forEach(function (d) { d.els.forEach(function (e) { if (e) e.classList.toggle("ger-off", d.id !== id); }); d.btn.classList.toggle("on", d.id === id); });
        var sec = document.getElementById(id); if (sec) sec.classList.remove("collapsed");
        var vs = visiveis(), i = vs.map(function (d) { return d.id; }).indexOf(id);
        ant.hidden = i <= 0; prox.hidden = i < 0 || i >= vs.length - 1; if (!prox.hidden) prox.textContent = "Próxima: " + vs[i + 1].t + " ›";
        window.scrollTo(0, 0);
      };
      defs.forEach(function (d) { var b = document.createElement("button"); b.type = "button"; b.className = "gt"; b.textContent = d.t; b.addEventListener("click", function () { root.classList.remove("ger-tudo"); mostrar(d.id); }); d.btn = b; bar.appendChild(b); });
      var tudo = document.createElement("button"); tudo.type = "button"; tudo.className = "gt gt-tudo"; tudo.textContent = "☰ Ver tudo";
      tudo.title = "Mostra todas as seções numa página só (como antes)"; tudo.addEventListener("click", function () { var on = root.classList.toggle("ger-tudo"); tudo.textContent = on ? "▦ Ver por abas" : "☰ Ver tudo"; if (!on) mostrar(atual); });
      bar.appendChild(tudo);
      cont.insertBefore(bar, cont.firstChild);
      var nav = document.createElement("div"); nav.className = "ger-nav";
      var ant = document.createElement("button"); ant.type = "button"; ant.textContent = "‹ Anterior";
      var prox = document.createElement("button"); prox.type = "button"; prox.className = "pri";
      ant.addEventListener("click", function () { var vs = visiveis(), i = vs.map(function (d) { return d.id; }).indexOf(atual); if (i > 0) mostrar(vs[i - 1].id); });
      prox.addEventListener("click", function () { var vs = visiveis(), i = vs.map(function (d) { return d.id; }).indexOf(atual); if (i >= 0 && i < vs.length - 1) mostrar(vs[i + 1].id); });
      nav.appendChild(ant); nav.appendChild(prox); cont.appendChild(nav);
      var atualizar = function () {
        defs.forEach(function (d) { var ck = d.item && d.item.querySelector(".sidebar-check"); d.btn.classList.toggle("ok", !!(ck && ck.textContent.indexOf("✅") >= 0)); d.btn.hidden = !!(d.item && d.item.style.display === "none"); });
        if (atual && visiveis().every(function (d) { return d.id !== atual; })) mostrar(visiveis()[0].id);
      };
      new MutationObserver(atualizar).observe(side, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["style"] });
      // quem manda "ir para a seção" (avisos de campo faltando) troca de aba
      var irOrig = window.irParaSecao; if (typeof irOrig === "function") window.irParaSecao = function (ev, id) { if (!root.classList.contains("ger-tudo")) { if (ev && ev.preventDefault) ev.preventDefault(); mostrar(id); return; } return irOrig.apply(this, arguments); };
      var valOrig = window.validarAntesDeGerar;
      if (typeof valOrig === "function") window.validarAntesDeGerar = function () { var r = valOrig.apply(this, arguments);
        if (!r && !root.classList.contains("ger-tudo")) { var e = document.querySelector(".campo-erro"), sec = e && e.closest(".section"); if (sec) { mostrar(sec.id); setTimeout(function () { e.scrollIntoView({ block: "center" }); }, 50); } } return r; };
      atualizar();
      // contrato já preenchido: começa na primeira seção que ainda falta; contrato novo: em Importar/buscar
      var inicio = function () { var pend = visiveis().filter(function (d) { return d.item && !d.btn.classList.contains("ok"); }); mostrar(pend.length ? pend[0].id : visiveis()[1] ? visiveis()[1].id : "ger-ini"); };
      if (comDados) { mostrar(visiveis()[1] ? visiveis()[1].id : "ger-ini"); setTimeout(function () { if (atual === (visiveis()[1] || {}).id) inicio(); }, 1800); }
      else mostrar("ger-ini");
    }
    function ir() {
      if (gerador) {
        // v36: telefone, e-mail, UC (CPFL) e RGI (Sabesp) não entram no texto do contrato: deixam de ser obrigatórios para gerar
        try { if (typeof obterCamposObrigatorios === "function" && !obterCamposObrigatorios.__v36) { var oco = obterCamposObrigatorios;
          window.obterCamposObrigatorios = function () { return oco.apply(this, arguments).filter(function (c) { return !/_(tel|email)$|^imv_(uc|rgi)$/.test(c.id); }); };
          window.obterCamposObrigatorios.__v36 = true; } } catch (x) {}
        var cid = document.getElementById("contractId");
        if (P.form && typeof aplicarDadosFormulario === "function") { try { aplicarDadosFormulario(P.form); } catch (x) {} if (cid) cid.value = P.novo || ""; }
        else if (P.campos && typeof mapearCamposAcroForm === "function") { // v25: "Fazer contrato" a partir do cadastro recebido
          try { var dc = mapearCamposAcroForm(P.campos, ""); aplicarDadosFormulario(dc); if (typeof reformatarCamposImportados === "function") reformatarCamposImportados(dc); if (typeof mostrarToast === "function") mostrarToast("📥 Dados do cadastro recebido preenchidos. Revise e complete."); } catch (x) {}
          if (cid) cid.value = P.novo || ""; }
        else if (P.cod && typeof carregarCadastroContratos === "function") {
          carregarCadastroContratos().then(function (l) {
            var it = (l || []).find(function (x) { return x.contractId === P.cod; });
            if (it) { aplicarDadosFormulario(it.campos); if (typeof reformatarCamposImportados === "function") reformatarCamposImportados(it.campos); }
            if (cid) cid.value = P.rasc ? (P.novo || "") : P.cod;
            // v34: só baixar o Excel e/ou o .json de um contrato pronto (sem conferir campos obrigatórios) e fechar
            if (P.auto) setTimeout(function () {
              try {
                if (P.auto === "word") { // v35: "Gerar contrato (Word)" pela ficha do contrato, sem abrir o gerador
                  var pend = (typeof calcularPendencias === "function" ? calcularPendencias() : []).map(function (p) { return p.label; });
                  if (!it || pend.length) { msg({ tipo: "gerador-auto-ok", achou: !!it, pend: pend }); return; }
                  var ultimo = "", t0 = window.mostrarToast; window.mostrarToast = function (t) { ultimo = String(t || ""); try { return t0 && t0.apply(this, arguments); } catch (x) {} };
                  Promise.resolve(gerarContratoWord()).then(function () {
                    setTimeout(function () { msg({ tipo: "gerador-auto-ok", achou: true, erro: /^❌/.test(ultimo) ? ultimo.replace(/^❌\s*/, "") : "" }); }, 1500);
                  }, function (x) { msg({ tipo: "gerador-auto-ok", achou: true, erro: String((x && x.message) || x) }); });
                  return;
                }
                if (P.auto === "pend") { // v36: só confere o que falta (as abas da ficha ficam verdes)
                  var pl = (typeof calcularPendencias === "function" ? calcularPendencias() : []).map(function (p) { return { id: p.id, label: p.label }; });
                  msg({ tipo: "gerador-auto-ok", achou: !!it, pend: pl }); return;
                }
                if (P.auto === "importar") { // v36: importar arquivo (.json, .xlsx, .pdf, .docx) ou cadastro recebido para a ficha do contrato
                  var antes = buildDataRow(), sti = document.getElementById("status_import_arquivo");
                  var depois = function () { setTimeout(function () { var l = null, er = ""; try { l = buildDataRow(); } catch (x) { er = String((x && x.message) || x); }
                    msg({ tipo: "gerador-auto-ok", achou: !!it, antes: antes, linha: l, status: sti ? sti.textContent.trim() : "", erro: er }); }, 1200); };
                  if (P.impCampos && typeof mapearCamposAcroForm === "function") { try { var dc0 = mapearCamposAcroForm(P.impCampos, ""); aplicarDadosFormulario(dc0); if (typeof reformatarCamposImportados === "function") reformatarCamposImportados(dc0); } catch (x) {} depois(); return; }
                  window.__impAqui = function (d) { window.__impAqui = null;
                    var arq = new File([d.buf], d.nome || "arquivo"), ev = { target: { files: [arq], value: "" } };
                    Promise.resolve(importarArquivo(ev)).then(depois, depois); };
                  msg({ tipo: "gerador-quer-arquivo" }); return;
                }
                if (/json/.test(P.auto)) salvarProgresso();
                if (/excel/.test(P.auto)) { var v0 = window.validarAntesDeGerar; window.validarAntesDeGerar = function () { return true; }; try { gerarExcel(); } finally { window.validarAntesDeGerar = v0; } }
                setTimeout(function () { msg({ tipo: "gerador-auto-ok", achou: !!it }); }, 1500); // dá tempo de os arquivos chegarem ao sistema
              } catch (x) { msg({ tipo: "gerador-auto-ok", erro: String((x && x.message) || x) }); }
            }, 300);
          });
        } else if (P.novo && cid && !cid.value) cid.value = P.novo;
        // v35: depois de preencher o nº do contrato, recalcula os avisos e a barra lateral
        [400, 1500].forEach(function (ms) { setTimeout(function () { try { if (typeof atualizarAvisoPendencias === "function") atualizarAvisoPendencias(); } catch (x) {} }, ms); });
        // o rodapé do app sai: os botões ficam no cabeçalho do sistema
        var st = document.createElement("style");
        st.textContent = ".barra-fixa{display:none!important}.container{padding-bottom:30px!important}" +
          "@media (min-width:1000px){.sidebar-rapido{display:block!important;position:fixed;left:10px;top:10px;width:210px;max-height:calc(100vh - 20px);overflow-y:auto;background:#fff;border:1px solid #cfdcf0;border-radius:10px;padding:12px;z-index:50}" +
          ".sidebar-rapido.completo{background:#eaf7ec;border-color:#a8dab1}.container,.main{margin-left:230px!important;max-width:none!important;margin-right:12px!important}}";
        document.head.appendChild(st);
        // v35: sem abas (volta a página inteira); cada item da barra lateral fica verde quando a seção está completa
        st.textContent += ".sidebar-item:has(.sidebar-check:not(:empty)){background:#e3f4e6;color:#1e7a34;border-left-color:#3aa655}.sidebar-item:has(.sidebar-check:not(:empty)):hover{background:#d3eed8}" +
          // v36: o título de cada seção completa volta a ficar verde (o visual do sistema tinha apagado), e a bolinha fica verde
          ".section.secao-completa{background:#f4fbf5!important;border-color:#a8dab1!important}.section.secao-completa>.section-header{background:#dff2e2!important}" +
          ".section.secao-completa .section-title{color:#1e7a34!important}.section.secao-completa .section-dot{background:#3aa655!important}";
        var av = document.getElementById("avisoPendencias");
        if (av) { var envia = function () { msg({ tipo: "gerador-status", texto: av.textContent.trim().slice(0, 160) }); }; new MutationObserver(envia).observe(av, { childList: true, subtree: true, characterData: true }); envia(); }
        // qualquer coisa digitada/clicada pela pessoa marca o formulário como "mexido"
        setTimeout(function () {
          var marcar = function (e) { if (e.isTrusted) msg({ tipo: "gerador-sujo" }); };
          document.addEventListener("input", marcar, true); document.addEventListener("change", marcar, true);
        }, 1500);
        return;
      }
      // v25: formulário interno (resumo) já preenchido com o cadastro recebido do cliente
      if (P.dados && typeof restaurarTextos === "function" && typeof restaurarRadiosECheckboxes === "function") {
        var dd = JSON.parse(JSON.stringify(P.dados)); dd.textos = dd.textos || {}; dd.radios = dd.radios || {};
        if (dd.textos.loc1_nome || dd.textos.loc2_nome) dd.radios.qtd_locatarios = dd.textos.loc2_nome ? "2" : "1";
        if (dd.textos.fiador1_nome || dd.textos.fiador2_nome) dd.radios.qtd_fiadores = dd.textos.fiador2_nome ? "2" : "1";
        if (P.imovel) { if (P.imovel.endereco) dd.textos.imovel_endereco = P.imovel.endereco; if (P.imovel.locador && !dd.textos.proprietario_nome) dd.textos.proprietario_nome = P.imovel.locador; if (P.imovel.valor && !dd.textos.imovel_valor) dd.textos.imovel_valor = P.imovel.valor; }
        if (dd.textos.dia_pagamento) dd.textos.dia_pagamento = String(dd.textos.dia_pagamento).replace(/\D/g, "").padStart(2, "0");
        if (/^\d{4}-\d{2}-\d{2}$/.test(dd.textos.imovel_data_inicio || "")) dd.textos.imovel_data_inicio = dd.textos.imovel_data_inicio.split("-").reverse().join("/");
        try { restaurarTextos(dd); restaurarRadiosECheckboxes(dd); } catch (x) {}
        ["atualizarUtilizacao", "atualizarAnimais", "atualizarEspecieOutro", "atualizarObsPadrao", "atualizarConjugeObrigatorio"].forEach(function (fn) { try { if (typeof window[fn] === "function") window[fn](); } catch (x) {} });
        try { if (typeof atualizarQtd === "function") { atualizarQtd("locatarios"); atualizarQtd("fiadores"); } } catch (x) {}
        try { if (typeof restaurarDocumentos === "function") restaurarDocumentos(dd.documentos || {}, {}); } catch (x) {}
        try { restaurarTextos(dd); } catch (x) {}
        // v26: gera o PDF direto (a ficha do cadastro já tem tudo), sem mostrar a página
        if (P.gerarPdf && typeof construirPDF === "function") setTimeout(function () {
          construirPDF().then(function (r) { var b = r.bytes, buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
            window.parent.postMessage({ tipo: "termo-pdf", nome: (typeof nomeArquivoBase === "function" ? nomeArquivoBase() : "Formulario Interno") + ".pdf", buf: buf }, "*", [buf]); })
          .catch(function (e) { window.parent.postMessage({ tipo: "termo-pdf", erro: String((e && e.message) || e) }, "*"); });
        }, 400);
        return;
      }
      if (!P.cod || typeof carregarCadastro !== "function") return;
      carregarCadastro().then(function (l) { var it = (l || []).find(function (x) { return x.codigo === P.cod; }); if (it && typeof selecionarResultadoBusca === "function") selecionarResultadoBusca(it); });
    }
    if (document.readyState === "complete") setTimeout(ir, 0); else window.addEventListener("load", function () { setTimeout(ir, 0); });
  }

  window.addEventListener("message", function (ev) {
    if (ev.source !== window.parent || !ev.data) return;
    var d = ev.data;
    if (d.tipo === "aviso") { if (typeof window.mostrarToast === "function") window.mostrarToast(d.texto); else alert(d.texto); return; }
    if (d.tipo !== "termo") return;
    var html = String(d.html || ""), avisos = [];
    if (/CADASTRO_APP_KEY\s*=\s*'[^']+'/.test(html)) avisos.push("este arquivo contém a chave da planilha externa. Apague a linha CADASTRO_APP_KEY antes de publicá-lo.");
    // termos: aceitar também contratos com débito ou encerrados na busca
    html = html.replace(/if \(status !== 'ATIVO'\) continue;/, "if (['ATIVO', 'DÉBITO EM ABERTO', 'ENCERRADO'].indexOf(status) < 0) continue;");
    // bibliotecas locais
    html = html.replace(/<script([^>]*)src="https?:\/\/[^"]+\/([^"\/]+\.js)"([^>]*)><\/script>/g, function (m, a, nome, b) {
      if (LOCAL[nome]) return '<script' + a + 'src="' + LOCAL[nome] + '"' + b + '></script>';
      avisos.push("a biblioteca " + nome + " não está disponível no sistema.");
      return "";
    });
    html = html.replace(/https?:\/\/[^'"]+\/pdf\.worker\.min\.js/g, "vendor/pdf.worker.min.js");
    // script que roda dentro do app: preenche o contrato, liga os botões do cabeçalho do sistema etc.
    var auto = "<script>(" + dentroDoApp.toString() + ")(" + JSON.stringify({ cod: d.codigo || "", novo: d.novoCodigo || "", form: d.form || null, rasc: d.rascunho || "", campos: d.campos || null, dados: d.dados || null, imovel: d.imovel || null, gerarPdf: !!d.gerarPdf, auto: d.auto || "", impCampos: d.impCampos || null }).replace(/</g, "\\u003c") + ");<\/script>";
    var aviso = avisos.length ? '<div style="background:#fde8ea;color:#c8192e;padding:8px 14px;font:600 13px system-ui">Aviso: ' + avisos.join(" ") + "</div>" : "";
    // visual igual ao do sistema (sem cabeçalho próprio, letras menores, página mais larga)
    var estilo = "<style>header{display:none!important}.intro{display:none!important}body{font-size:14px;line-height:1.45;background:#f0f4fb}" +
      ".main,.container{max-width:1180px!important;padding:14px 18px 130px!important}" +
      ".card,.section{border-radius:8px!important;box-shadow:none!important;border:1px solid #cfdcf0!important;margin-bottom:12px!important}" +
      ".card-header,.section-header{padding:9px 16px!important;border-radius:8px 8px 0 0!important;background:#e8eef8!important}" +
      ".card-header h2,.section-title{font-family:'Source Sans 3',system-ui,sans-serif!important;font-size:15px!important;font-weight:700!important;color:#1a2d6b!important}" +
      ".card-body,.section-body{padding:14px 16px!important}.field-group{margin-bottom:12px!important}.grid2,.grid3,.grid-2,.grid-3,.grid-4{gap:12px!important}" +
      "label{font-size:12px!important;letter-spacing:.04em!important;color:#5f6b85!important;margin-bottom:4px!important}" +
      "input[type=text],input[type=date],input[type=number],select,textarea{padding:7px 10px!important;border:1px solid #cfdcf0!important;border-radius:6px!important;font-size:14px!important}" +
      ".opcao{padding:4px 11px!important;font-size:13px!important;border-width:1px!important}" +
      ".subbloco-titulo{font-family:'Source Sans 3',system-ui,sans-serif!important;font-size:13px!important;text-transform:uppercase;letter-spacing:.04em;color:#1a2d6b!important}" +
      ".btn{padding:8px 16px!important;border-radius:6px!important;font-size:13.5px!important}.barra-acoes{padding:8px 16px!important}.barra-conteudo{max-width:1180px!important}" +
      ".dropzone,.dropzone-import{padding:12px!important}.preview-card{padding:24px 28px!important}</style>";
    html = html.replace(/<\/head>/i, function (m) { return estilo + m; });
    html = html.replace(/<body[^>]*>/i, function (m) { return m + aviso; });
    html = html.replace(/<\/body>/i, function () { return auto + "</body>"; });
    instalarFetch(d.xlsx, d.arquivos || {});
    document.open(); document.write(html); document.close();
    instalarFetch(d.xlsx, d.arquivos || {}); // garante a troca também depois da reabertura do documento
    avisarDownload();
  });
  window.parent.postMessage({ tipo: "termo-pronto", versao: 36 }, "*"); // v27: o sistema confere a versão deste arquivo (v34: downloads do gerador pelo sistema)
})();
