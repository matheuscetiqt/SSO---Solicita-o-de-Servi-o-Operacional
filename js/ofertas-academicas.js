
import { OFERTAS } from "./ofertas-dados.js";
import { auth } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.2.1/firebase-auth.js";

let aba = "pos";
let chartModalidade, chartArea;

const $ = id => document.getElementById(id);

const fmt = v =>
    v === "" || v === null || v === undefined ? "—" : String(v);

const unique = arr =>
    [...new Set(
        arr.filter(v => v !== "" && v !== null && v !== undefined).map(String)
    )].sort((a,b) => a.localeCompare(b,"pt-BR",{numeric:true}));

const dataAtual = () => aba === "pos" ? OFERTAS.pos : OFERTAS.ext;

onAuthStateChanged(auth, user => {
    if (!user) window.location.href = "index.html";
});

$("btnSair").addEventListener("click", async () => {
    await signOut(auth);
    window.location.href = "index.html";
});

function preencherSelect(id, values) {
    const el = $(id);
    const atual = el.value;

    el.innerHTML =
        '<option value="">Todas</option>' +
        unique(values).map(v =>
            `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`
        ).join("");

    if ([...el.options].some(o => o.value === atual)) {
        el.value = atual;
    }
}

function escapeHtml(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[c]));
}

function carregarFiltros() {
    const dados = dataAtual();

    preencherSelect("fArea", aba === "pos" ? dados.map(x => x.area) : []);
    preencherSelect("fModalidade", dados.map(x => x.modalidade));
    preencherSelect("fPeriodo", aba === "pos" ? dados.map(x => x.oferta) : []);

    $("fArea").parentElement.style.display = aba === "pos" ? "" : "none";
    $("wrapPeriodo").style.display = aba === "pos" ? "" : "none";
}

function filtrados() {
    const q = $("fBusca").value.trim().toLocaleLowerCase("pt-BR");
    const area = $("fArea").value;
    const mod = $("fModalidade").value;
    const per = $("fPeriodo").value;

    return dataAtual().filter(x =>
        (!q || x.curso.toLocaleLowerCase("pt-BR").includes(q)) &&
        (!area || x.area === area) &&
        (!mod || x.modalidade === mod) &&
        (!per || x.oferta === per)
    );
}

function atualizar() {
    const dados = filtrados();

    const areas = aba === "pos"
        ? unique(dados.map(x => x.area))
        : unique(dados.map(x => x.area).filter(Boolean));

    $("kpiTotal").textContent = dados.length;
    $("kpiModalidades").textContent = unique(dados.map(x => x.modalidade)).length;
    $("kpiAreas").textContent = aba === "pos" ? areas.length : "—";
    $("kpiPeriodos").textContent = aba === "pos"
        ? unique(dados.map(x => x.oferta)).length
        : "—";

    $("tituloTabela").textContent =
        aba === "pos" ? "Cursos de Pós-Graduação" : "Cursos de Extensão";

    $("subtituloTabela").textContent =
        aba === "pos"
            ? "Dados da aba Oferta - Pós-Graduação - 2027."
            : "Somente as colunas A, C, D, E, F, G e H da aba Oferta - Extensão - 2027.";

    $("contadorTabela").textContent = `${dados.length} registro(s)`;

    const cols = aba === "pos" ? [
        ["Curso","curso"],
        ["Área","area"],
        ["Oferta","oferta"],
        ["Modalidade","modalidade"],
        ["C.H.","cargaHoraria"],
        ["C.H. síncrona","sincrona"],
        ["C.H. assíncrona","assincrona"],
        ["Duração","duracao"],
        ["Vagas","vagas"],
        ["Início das aulas","inicioAulas"],
        ["Término das aulas","terminoAulas"],
        ["Iniciou","iniciou"]
    ] : [
        ["Curso","curso"],
        ["Status","status"],
        ["Modalidade","modalidade"],
        ["C.H.","cargaHoraria"],
        ["C.H. síncrona","sincrona"],
        ["C.H. assíncrona","assincrona"],
        ["Duração","duracao"]
    ];

    $("theadOfertas").innerHTML =
        "<tr>" + cols.map(c => `<th>${c[0]}</th>`).join("") + "</tr>";

    $("tbodyOfertas").innerHTML = dados.map(x =>
        "<tr>" + cols.map(c => `
            <td>${
                c[1] === "modalidade"
                    ? `<span class="oferta-pill">${escapeHtml(fmt(x[c[1]]))}</span>`
                    : escapeHtml(
                        c[1] === "inicioAulas" || c[1] === "terminoAulas"
                            ? formatarData(x[c[1]])
                            : fmt(x[c[1]])
                    )
            }</td>`
        ).join("") + "</tr>"
    ).join("") || `<tr><td colspan="${cols.length}">Nenhum registro encontrado.</td></tr>`;

    desenharGraficos(dados);
}

function formatarData(v) {
    if (!v) return "A definir";

    const d = new Date(v + "T12:00:00");

    return Number.isNaN(d.getTime())
        ? v
        : d.toLocaleDateString("pt-BR");
}

function desenharGraficos(dados) {
    const modalidades = contar(dados.map(x => x.modalidade));

    const areas = contar(
        aba === "pos"
            ? dados.map(x => x.area)
            : dados.map(x => x.duracao)
    );

    if (chartModalidade) chartModalidade.destroy();
    if (chartArea) chartArea.destroy();

    chartModalidade = new Chart($("chartModalidade"), {
        type: "doughnut",
        data: {
            labels: Object.keys(modalidades),
            datasets: [{
                data: Object.values(modalidades),
                backgroundColor: [
                    "#1769aa",
                    "#e7a23b",
                    "#38a38a",
                    "#8b6cc1",
                    "#d46b83"
                ]
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: "bottom" }
            }
        }
    });

    chartArea = new Chart($("chartArea"), {
        type: "bar",
        data: {
            labels: Object.keys(areas),
            datasets: [{
                label: aba === "pos" ? "Cursos por área" : "Cursos por duração",
                data: Object.values(areas),
                backgroundColor: "#2697c8",
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: "y",
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: {
                    beginAtZero: true,
                    ticks: { precision: 0 }
                }
            }
        }
    });
}

function contar(arr) {
    return arr.reduce((o,v) => {
        const k = fmt(v);
        o[k] = (o[k] || 0) + 1;
        return o;
    }, {});
}

document.querySelectorAll(".oferta-tab").forEach(btn => {
    btn.addEventListener("click", () => {
        aba = btn.dataset.tab;

        document.querySelectorAll(".oferta-tab").forEach(b =>
            b.classList.toggle("active", b === btn)
        );

        $("fBusca").value = "";
        $("fArea").value = "";
        $("fModalidade").value = "";
        $("fPeriodo").value = "";

        carregarFiltros();
        atualizar();
    });
});

["fBusca","fArea","fModalidade","fPeriodo"].forEach(id => {
    $(id).addEventListener(
        id === "fBusca" ? "input" : "change",
        atualizar
    );
});

$("btnLimpar").addEventListener("click", () => {
    ["fBusca","fArea","fModalidade","fPeriodo"].forEach(id => {
        $(id).value = "";
    });

    atualizar();
});

$("btnExportar").addEventListener("click", () => {
    const dados = filtrados();

    const exportRows = dados.map(x =>
        aba === "pos"
            ? {
                "Curso": x.curso,
                "Área": x.area,
                "Oferta": x.oferta,
                "Modalidade": x.modalidade,
                "Carga horária": x.cargaHoraria,
                "Carga síncrona": x.sincrona,
                "Carga assíncrona": x.assincrona,
                "Duração": x.duracao,
                "Vagas": x.vagas,
                "Início das aulas": formatarData(x.inicioAulas),
                "Término das aulas": formatarData(x.terminoAulas),
                "Iniciou": x.iniciou
            }
            : {
                "Curso": x.curso,
                "Status": x.status,
                "Modalidade": x.modalidade,
                "Carga horária": x.cargaHoraria,
                "Carga síncrona": x.sincrona,
                "Carga assíncrona": x.assincrona,
                "Duração": x.duracao
            }
    );

    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(exportRows),
        "Ofertas"
    );

    XLSX.writeFile(
        wb,
        `Ofertas_${aba === "pos" ? "Pos-Graduacao" : "Extensao"}_2027.xlsx`
    );
});

carregarFiltros();
atualizar();
