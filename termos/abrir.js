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
      if (gerador && window.__embMsg && window.__embMsg(d)) return; // v37: gerador dentro da ficha do contrato
      if (d.tipo !== "acao" || !gerador) return;
      if (d.acao === "rascunho-json") salvarProgresso();
      if (d.acao === "limpar") limparTudo();
      if (d.acao === "word") gerarContratoWord();
      if (d.acao === "excel") { var v1 = window.validarAntesDeGerar; window.validarAntesDeGerar = function () { return true; }; try { gerarExcel(); } finally { window.validarAntesDeGerar = v1; } }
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

    // v37: o gerador DENTRO da ficha do contrato. As abas são as da ficha (no sistema); aqui só aparece a seção da aba escolhida,
    // com as mesmas perguntas, pills, datas por extenso, "Gerar Observações", "Buscar no Cadastro" e "Import Especial" do gerador.
    function embutir() {
      var root = document.documentElement, cont = document.querySelector(".container"); if (!cont) return;
      root.classList.add("ger-emb");
      var css = document.createElement("style");
      css.textContent = ".ger-emb header,.ger-emb .sidebar-rapido,.ger-emb .barra-fixa,.ger-emb #contractIdBar{display:none!important}" +
        ".ger-emb body{padding:0!important;margin:0!important}.ger-emb .container,.ger-emb .main{margin:0 auto!important;max-width:none!important;padding:10px 12px 60px!important}" +
        ".ger-emb .ger-off{display:none!important}.ger-emb .section{margin-bottom:10px!important}" +
        ".ger-emb .section .toggle-icon{display:none!important}.ger-emb .section-header{cursor:default!important}" +
        ".ger-trava .section-body{pointer-events:none;opacity:.78}.ger-trava .btn-limpar-secao{display:none!important}.ger-trava .section-title::after{content:'  🔒 vem do cadastro';font-size:.72em;font-weight:600;color:#7a5a00}" +
        ".tm-slots{display:grid;grid-template-columns:1fr 1fr;gap:16px}.tm-slot small{display:block;color:#5f6b85;margin-top:6px;font-size:.8rem}.opcao-btn.ger-tm-off{opacity:.35;pointer-events:none}" +
        ".ger-clausulas{margin-top:2px;padding-top:6px;border-top:1px dashed #cfdcf0}.ger-soler .section-body,.ger-soler .busca-cadastro-card,.ger-soler #dropzone_import{pointer-events:none}.ger-soler .btn-limpar-secao{display:none!important}.ger-clausulas>.sublabel{display:block;margin:0!important;padding:0!important;border:0!important}" +
        ".ger-emb .section-body-contrato{align-items:start!important}.ger-emb .section-body-contrato>div{align-content:start}" +
        ".ger-soler .section,.ger-soler .section.secao-completa{background:#fff!important;border-color:#cfdcf0!important}.ger-soler .section>.section-header,.ger-soler .section.secao-completa>.section-header{background:#eef1f6!important}" +
        ".ger-soler .section .section-title{color:#1a2d6b!important}.ger-soler .section-dot{display:none!important}.ger-soler .section-title::after{content:'  🔒';font-size:.8em}" +
        ".ger-soler .field input,.ger-soler .field select,.ger-soler .field textarea{background:#f6f8fb!important;border-color:#dfe6f1!important}";
      document.head.appendChild(css);
      window.toggleSection = function () {}; // as seções não abrem/fecham: cada aba mostra a sua
      // a seção que fica completa não se fecha (cada aba mostra só a sua seção, sempre aberta)
      [].forEach.call(document.querySelectorAll(".section"), function (x) { x.classList.remove("collapsed");
        new MutationObserver(function () { if (x.classList.contains("collapsed")) x.classList.remove("collapsed"); }).observe(x, { attributes: true, attributeFilter: ["class"] }); });
      var $id = function (i) { return document.getElementById(i); };
      // as abas da ficha
      var G = { imp: ["dropzone_import", ".busca-cadastro-card"], imv: ["sec-imovel"], lcd: ["sec-locadores"], ctt: ["sec-contrato"], lct: ["sec-locatarios"], gar: ["sec-garantia"], fdr: ["sec-fiadores"], st: ["sec-testemunhas", "sec-obs"] };
      var MAPA = { "sec-imovel": "imv", "sec-locadores": "lcd", "sec-contrato": "ctt", "sec-locatarios": "lct", "sec-garantia": "gar", "sec-fiadores": "fdr", "sec-testemunhas": "st", "sec-obs": "st" };
      function mostrar(aba) {
        var alvo = (G[aba] || []).map(function (x) { return x.charAt(0) === "." ? document.querySelector(x) : $id(x); });
        [].forEach.call(cont.children, function (x) { x.classList.toggle("ger-off", alvo.indexOf(x) < 0); });
        window.scrollTo(0, 0);
      }
      // v38: cláusulas especiais (desconto/carência e área de inundação) ficam na aba Contrato; testemunhas vão junto com as observações
      var tsb = document.querySelector("#sec-contrato .section-body");
      // testemunhas: começa com Linyston e André; um clique troca cada uma por Eliana ou Vanilda
      var card1 = $id("testemunha1_card"), cardsGrid = card1 && card1.parentNode, slots = [0, 0], OPS = [[1, 4, 3], [2, 4, 3]], TN = { 1: "Linyston", 2: "André", 3: "Vanilda", 4: "Eliana" }, sw = null;
      function desenharSlots() { if (!sw) return;
        [].forEach.call(sw.querySelectorAll("[data-tm]"), function (b) { var s = +b.getAttribute("data-tm-slot"), n = +b.getAttribute("data-tm"); b.classList.toggle("selecionada", slots[s] === n); b.classList.toggle("ger-tm-off", slots[1 - s] === n); });
        [0, 1].forEach(function (s) { var i = sw.querySelector('[data-tm-info="' + s + '"]'), t = slots[s] && typeof TESTEMUNHAS_FIXAS !== "undefined" ? TESTEMUNHAS_FIXAS[slots[s] - 1] : null; i.textContent = t ? t.nome + " · RG " + t.rg + " · CPF " + t.cpf : "Escolha uma pessoa"; }); }
      function aplicarSlots() { [1, 2, 3, 4].forEach(function (n) { var c = $id("testemunha" + n); if (c) c.checked = slots.indexOf(n) >= 0; }); try { if (typeof atualizarTestemunhasValidacao === "function") atualizarTestemunhasValidacao(); } catch (x) {} desenharSlots(); }
      function lerSlots() { var ch = [1, 2, 3, 4].filter(function (n) { var c = $id("testemunha" + n); return c && c.checked; }); slots = [0, 0];
        for (var i = 0; i < OPS[0].length && ch.length; i++) { var a = OPS[0][i]; if (ch.indexOf(a) < 0) continue; var resto = ch.filter(function (n) { return n !== a; }); if (!resto.length || OPS[1].indexOf(resto[0]) >= 0) { slots = [a, resto[0] || 0]; break; } }
        if (!slots[0] && ch.length && OPS[1].indexOf(ch[0]) >= 0) slots = [0, ch[0]];
        if (!ch.length && P.testPadrao) { slots = [1, 2]; aplicarSlots(); return; } // contrato em preparo sem testemunhas: Linyston e André
        desenharSlots(); }
      if (cardsGrid) {
        cardsGrid.style.display = "none";
        sw = document.createElement("div"); sw.className = "tm-slots";
        sw.innerHTML = [0, 1].map(function (s) { return '<div class="field tm-slot"><label>Testemunha ' + (s + 1) + '</label><div class="opcoes-grupo">' + OPS[s].map(function (n) { return '<div class="opcao-btn" data-tm-slot="' + s + '" data-tm="' + n + '">' + TN[n] + '</div>'; }).join("") + '</div><small data-tm-info="' + s + '"></small></div>'; }).join("");
        cardsGrid.parentNode.insertBefore(sw, cardsGrid);
        sw.addEventListener("click", function (e) { var b = e.target.closest("[data-tm]"); if (!b) return; slots[+b.getAttribute("data-tm-slot")] = +b.getAttribute("data-tm"); aplicarSlots(); msg({ tipo: "gerador-sujo" }); relatar(); });
        var ts0 = window.testemunhasSelecionadas;
        if (typeof ts0 === "function") window.testemunhasSelecionadas = function () { if (slots[0] && slots[1] && typeof TESTEMUNHAS_FIXAS !== "undefined") return [TESTEMUNHAS_FIXAS[slots[0] - 1], TESTEMUNHAS_FIXAS[slots[1] - 1]]; return ts0.apply(this, arguments); };
      }
      var fDesc = $id("tipo_desconto") && $id("tipo_desconto").closest(".field"), fInu = $id("obs_area_inundacao") && $id("obs_area_inundacao").closest(".field");
      if (tsb && fDesc && fInu) {
        // na coluna da esquerda do Contrato, logo abaixo do valor: desconto/carência (já estava ali) e área de inundação
        var esq = fDesc.parentNode, bx = document.createElement("div"); bx.className = "ger-clausulas col-span-2"; bx.innerHTML = '<span class="sublabel">📌 Cláusulas especiais</span>';
        esq.insertBefore(bx, fDesc); fInu.classList.remove("col-span-3"); fInu.classList.add("col-span-2"); esq.insertBefore(fInu, fDesc.nextSibling);
        try { ["tipo_desconto", "desconto_meses", "desconto_valor", "obs_area_inundacao"].forEach(function (k) { FIELD_TO_SECAO[k] = "sec-contrato"; }); } catch (x) {}
      }
      // prazo: Residenciais = 30 meses (sozinho); Comerciais = escolher 30 ou 60
      var prazoAuto = false;
      function ajustarPrazo() { var fins = ($id("fins") || {}).value || "", b60 = document.querySelector('.opcao-btn[data-for="prazo"][data-valor^="60"]'); if (b60) b60.style.display = fins === "RESIDENCIAIS" ? "none" : ""; }
      var so0 = window.selecionarOpcao;
      if (typeof so0 === "function") window.selecionarOpcao = function (campo) {
        var r = so0.apply(this, arguments), val = ($id(campo) || {}).value || "", pz = $id("prazo");
        if (campo === "fins" && pz) {
          if (val === "RESIDENCIAIS" && pz.value !== "30 (Trinta)") { if (typeof selecionarOpcaoUnica === "function") selecionarOpcaoUnica("prazo", "30 (Trinta)", window.recalcularDatasContrato); prazoAuto = true; }
          else if (val !== "RESIDENCIAIS" && prazoAuto) { pz.value = ""; [].forEach.call(document.querySelectorAll('.opcao-btn[data-for="prazo"]'), function (b) { b.classList.remove("selecionada"); }); try { recalcularDatasContrato(); } catch (x) {} prazoAuto = false; }
          ajustarPrazo();
        }
        if (campo === "prazo") prazoAuto = false;
        relatar(); return r; };
      // imóvel e locadores: vêm do cadastro do sistema (ficam travados aqui)
      function travar(t) {
        [["imv", "sec-imovel"], ["lcd", "sec-locadores"]].forEach(function (x) { var s = $id(x[1]); if (s) s.classList.toggle("ger-trava", !!(t && t[x[0]])); });
        [].forEach.call(document.querySelectorAll('#buscaCategorias [data-categoria="IMOVEL"],#buscaCategorias [data-categoria="LOCADOR"]'), function (b) { var esc = t && t.imv && !t.livre; b.style.display = esc ? "none" : ""; if (esc) b.classList.remove("selecionada"); });
      }
      var adf = window.aplicarDadosFormulario, dentro = false;
      function aplicarCad() { if (!window.__cad || typeof adf !== "function") return; dentro = true; try { adf(window.__cad); if (typeof reformatarCamposImportados === "function") reformatarCamposImportados(window.__cad); } catch (x) {} dentro = false; }
      if (typeof adf === "function") window.aplicarDadosFormulario = function () {
        var r = adf.apply(this, arguments);
        if (!dentro) { aplicarCad(); lerSlots(); ajustarPrazo(); relatar(); }
        return r; };
      // estado para a ficha: abas completas, o que falta (por aba), garantia…
      function estado() {
        var pend = [], porAba = {}, ok = {}, vv = function (i) { var e = $id(i); return e ? String(e.value || "") : ""; };
        try { pend = (calcularPendencias() || []).map(function (p) { var sec = (typeof FIELD_TO_SECAO !== "undefined" && FIELD_TO_SECAO[p.id]) || (/observa/i.test(p.id + " " + p.label) ? "sec-obs" : ""), a = MAPA[sec] || "";
          if (a) porAba[a] = (porAba[a] || 0) + 1; return { id: p.id, label: p.label, aba: a }; }); } catch (x) {}
        Object.keys(MAPA).forEach(function (s) { var e = $id(s); ok[MAPA[s]] = !!(e && e.classList.contains("secao-completa")) || (s === "sec-obs" && /✅/.test(($id("check-sec-obs") || {}).textContent || "")); });
        var sf = $id("sec-fiadores");
        var so = $id("sec-obs"), obsOk = !!(so && so.classList.contains("secao-completa")) || /✅/.test(($id("check-sec-obs") || {}).textContent || ""), tsc = $id("sec-testemunhas");
        ok.st = obsOk && !!(tsc && tsc.classList.contains("secao-completa"));
        return { pend: pend, porAba: porAba, ok: ok, obsOk: obsOk, garantia: vv("garantia"), fins: vv("fins"), imvRua: vv("imv_rua"), obs: vv("observacoes"), fiadores: !!(sf && sf.style.display !== "none") };
      }
      var tmr = null;
      function relatar() { clearTimeout(tmr); tmr = setTimeout(function () { try { desenharSlots(); } catch (x) {} try { if (typeof atualizarAvisoPendencias === "function") atualizarAvisoPendencias(); } catch (x) {} msg({ tipo: "ger-estado", estado: estado() }); }, 200); }
      document.addEventListener("input", relatar, true); document.addEventListener("change", relatar, true);
      document.addEventListener("click", function () { setTimeout(relatar, 30); }, true);
      var cid = $id("contractId"); function poeCid() { if (cid && P.cid) cid.value = P.cid; }
      // mensagens da ficha
      window.__embMsg = function (d) {
        if (d.tipo === "ger-aba") { mostrar(d.aba); return true; }
        if (d.tipo === "ger-cad") { // imóvel + locadores do cadastro do sistema
          try { var it = processarLinhaCadastro(d.row) || { campos: {} }, cc = {}; Object.keys(it.campos || {}).forEach(function (k) { if (/^(imv_|lcd|num_lcd)/.test(k)) cc[k] = it.campos[k]; });
            window.__cad = d.travar && (d.travar.imv || d.travar.lcd) ? cc : null; dentro = true; try { adf(cc); if (typeof reformatarCamposImportados === "function") reformatarCamposImportados(cc); } finally { dentro = false; } } catch (x) {}
          travar(d.travar); relatar(); return true; }
        if (d.tipo === "ger-set") { // ex.: conta da caução escolhida no sistema
          try { var it2 = processarLinhaCadastro(d.row) || { campos: {} }, c2 = {}, re = new RegExp(d.re); Object.keys(it2.campos || {}).forEach(function (k) { if (re.test(k)) c2[k] = it2.campos[k]; }); dentro = true; try { adf(c2); } finally { dentro = false; } } catch (x) {}
          relatar(); return true; }
        if (d.tipo === "ger-campos") { // cadastro recebido do cliente ("Fazer contrato")
          try { var dc = mapearCamposAcroForm(d.campos, ""); window.aplicarDadosFormulario(dc); if (typeof reformatarCamposImportados === "function") reformatarCamposImportados(dc); if (typeof mostrarToast === "function") mostrarToast("📥 Dados do cadastro recebido preenchidos. Revise e complete."); } catch (x) {}
          return true; }
        if (d.tipo === "ger-pedir") { var l = null, er = ""; try { aplicarCad(); poeCid(); l = buildDataRow(); } catch (x) { er = String((x && x.message) || x); }
          msg({ tipo: "ger-resp", id: d.id, linha: l, erro: er, estado: estado() }); return true; }
        return false;
      };
      if ((P.embedNovo || P.testPadrao) && sw) { lerSlots(); if (!slots[0] && !slots[1]) { slots = [1, 2]; aplicarSlots(); } } else lerSlots();
      if (P.soLer) root.classList.add("ger-soler");
      travar(P.travar); if (P.cadRow) window.__embMsg({ tipo: "ger-cad", row: P.cadRow, travar: P.travar });
      mostrar(P.aba || "imv"); ajustarPrazo(); poeCid();
      setTimeout(function () { root.classList.add("ger-pronto"); }, 60);
      [300, 1200, 2500].forEach(function (ms) { setTimeout(function () { poeCid(); relatar(); }, ms); });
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
        if (P.embed) { setTimeout(function () { document.documentElement.classList.add("ger-pronto"); }, 6000); embutir(); }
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
    var auto = "<script>(" + dentroDoApp.toString() + ")(" + JSON.stringify({ cod: d.codigo || "", novo: d.novoCodigo || "", form: d.form || null, rasc: d.rascunho || "", campos: d.campos || null, dados: d.dados || null, imovel: d.imovel || null, gerarPdf: !!d.gerarPdf, auto: d.auto || "", impCampos: d.impCampos || null, embed: !!d.embed, embedNovo: !!d.embedNovo, cid: d.cid || "", aba: d.aba || "", travar: d.travar || null, cadRow: d.cadRow || null, testPadrao: !!d.testPadrao, soLer: !!d.soLer }).replace(/</g, "\\u003c") + ");<\/script>";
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
    // v38: dentro da ficha: nada aparece até as abas estarem montadas (não "monta aos poucos") e tudo mais compacto (tela de PC)
    if (d.embed) estilo += "<style>html:not(.ger-pronto) body{visibility:hidden!important}" +
      ".ger-emb body{font-size:13px;line-height:1.35}.ger-emb .container,.ger-emb .main{padding:6px 8px 30px!important}" +
      ".ger-emb .section{margin-bottom:6px!important}.ger-emb .section-header{padding:5px 12px!important}.ger-emb .section-title{font-size:14px!important}" +
      ".ger-emb .section-body{padding:8px 12px!important;gap:7px!important}.ger-emb .section-body-contrato{gap:12px!important}" +
      ".ger-emb .grid-2,.ger-emb .grid-3,.ger-emb .grid-4,.ger-emb .section-body-contrato>div{gap:6px 12px!important}" +
      ".ger-emb .field{gap:2px!important}.ger-emb label,.ger-emb .field label{font-size:10.5px!important;margin-bottom:0!important}" +
      ".ger-emb .field input:not([type=checkbox]),.ger-emb .field select,.ger-emb .field textarea,.ger-emb input[type=text]{padding:4px 8px!important;font-size:13px!important;min-height:0!important}" +
      ".ger-emb .field textarea{min-height:44px!important}.ger-emb #observacoes{min-height:200px!important}" +
      ".ger-emb .opcao-btn{padding:4px 10px!important;font-size:12.5px!important}.ger-emb .opcao-btn-nacionalidade{padding:5px 4px!important}.ger-emb .opcao-btn-compacta{padding:3px 6px!important}" +
      ".ger-emb .opcoes-grupo{gap:5px!important}.ger-emb .sublabel{padding-top:6px!important;margin-top:0!important;font-size:13px!important}.ger-emb .divider{margin:2px 0!important}" +
      ".ger-emb .confirm-pill{padding:1px 8px!important;font-size:10px!important;margin-top:2px!important}.ger-emb .campo-dica{font-size:11px!important}" +
      ".ger-emb .btn-calendario,.ger-emb .chip-atalho{padding:2px 7px!important}.ger-emb .busca-cadastro-card,.ger-emb .dropzone-import,.ger-emb #dropzone_import{padding:10px 12px!important;margin-bottom:8px!important}" +
      ".ger-emb .section-body-contrato>div[style*=dashed]{padding:10px 10px 8px!important}" +
      ".ger-emb .btn-secundario{padding:5px 12px!important;margin:2px 0 6px!important;font-size:13px!important}.ger-emb .tm-slots{gap:12px!important}.ger-emb .tm-slot small{margin-top:3px!important}" +
      // Import Especial em 2 colunas: busca à esquerda, a pessoa escolhida à direita (cabe sem rolar a janela)
      ".ger-emb .ie-overlay{padding:6px!important;align-items:stretch!important;overflow:hidden!important}" +
      ".ger-emb .ie-modal{max-width:1160px!important;max-height:calc(100vh - 12px);display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);grid-template-rows:auto auto auto auto minmax(0,1fr);column-gap:16px;padding:10px 14px!important;overflow:hidden}" +
      ".ger-emb .ie-header,.ger-emb .ie-sub{grid-column:1/-1}.ger-emb .ie-sub{margin-bottom:6px!important}.ger-emb .ie-modal>input[type=text]{grid-column:1;padding:6px 10px!important}" +
      ".ger-emb .ie-status{grid-column:1}.ger-emb .ie-resultados{grid-column:1;max-height:none!important;min-height:0;overflow:auto!important}" +
      ".ger-emb .ie-res{padding:5px 10px!important}.ger-emb .ie-detalhe{grid-column:2;grid-row:3/6;overflow:auto;min-height:0;margin:0!important;padding-top:0!important;border-top:0!important}" +
      ".ger-emb .conf-cad-ov{padding:6px!important}.ger-emb .conf-cad{max-height:calc(100vh - 12px)!important;padding:10px 14px!important}</style>";
    html = html.replace(/<\/head>/i, function (m) { return estilo + m; });
    html = html.replace(/<body[^>]*>/i, function (m) { return m + aviso; });
    html = html.replace(/<\/body>/i, function () { return auto + "</body>"; });
    instalarFetch(d.xlsx, d.arquivos || {});
    document.open(); document.write(html); document.close();
    instalarFetch(d.xlsx, d.arquivos || {}); // garante a troca também depois da reabertura do documento
    avisarDownload();
  });
  window.parent.postMessage({ tipo: "termo-pronto", versao: 38 }, "*"); // v27: o sistema confere a versão deste arquivo (v34: downloads do gerador pelo sistema)
})();
