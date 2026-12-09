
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


function normalizarModalidade(valor) {
    if (!valor) return valor;

    const modalidade = String(valor).trim();

    if (modalidade.toUpperCase() === "EAD") {
        return "EaD";
    }

    return modalidade;
}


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
    preencherSelect(
    "fModalidade",
    dados.map(x => normalizarModalidade(x.modalidade))
);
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
        (!mod || normalizarModalidade(x.modalidade) === mod) &&
        (!per || x.oferta === per)
    );
}

function atualizar() {
    const dados = filtrados();

    const areas = aba === "pos"
        ? unique(dados.map(x => x.area))
        : unique(dados.map(x => x.area).filter(Boolean));

    $("kpiTotal").textContent = dados.length;
    $("kpiModalidades").textContent = unique(
    dados.map(x => normalizarModalidade(x.modalidade))
).length;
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
    ? `<span class="oferta-pill">${escapeHtml(normalizarModalidade(x[c[1]]))}</span>`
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
    const modalidades = contar(
    dados.map(x => normalizarModalidade(x.modalidade))
);
    const areas = contar(
        aba === "pos"
            ? dados.map(x => x.area)
            : dados.map(x => x.duracao)
    );

    if (chartModalidade) chartModalidade.destroy();
    if (chartArea) chartArea.destroy();

    const paleta = [
        "#1769AA",
        "#2697C8",
        "#20A89A",
        "#F0A12E",
        "#E76570",
        "#8264A8"
    ];

    // Plugin: percentual dentro dos segmentos da rosca
    const rotulosRosca = {
        id: "rotulosRosca",

        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            const dataset = chart.data.datasets[0];
            const meta = chart.getDatasetMeta(0);

            const total = dataset.data.reduce(
                (soma, valor) => soma + Number(valor || 0), 0
            );

            if (!total) return;

            ctx.save();
            ctx.font = "bold 12px Poppins, sans-serif";
            ctx.fillStyle = "#FFFFFF";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            meta.data.forEach((arco, i) => {
                const valor = Number(dataset.data[i] || 0);
                const percentual = (valor / total) * 100;

                if (percentual < 5) return;

                const pos = arco.tooltipPosition();

                ctx.fillText(
                    percentual.toLocaleString("pt-BR", {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1
                    }) + "%",
                    pos.x,
                    pos.y
                );
            });

            ctx.restore();
        }
    };

    // Plugin: total e identificação no centro da rosca
    const centroRosca = {
        id: "centroRosca",

        afterDraw(chart) {
            const { ctx, chartArea } = chart;

            if (!chartArea) return;

            const total = chart.data.datasets[0].data.reduce(
                (soma, valor) => soma + Number(valor || 0), 0
            );

            const x = (chartArea.left + chartArea.right) / 2;
            const y = (chartArea.top + chartArea.bottom) / 2;

            ctx.save();
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            ctx.fillStyle = "#173B59";
            ctx.font = "bold 23px Poppins, sans-serif";
            ctx.fillText(
                total.toLocaleString("pt-BR"),
                x,
                y - 7
            );

            ctx.fillStyle = "#718096";
            ctx.font = "10px Poppins, sans-serif";
            ctx.fillText("CURSOS", x, y + 15);

            ctx.restore();
        }
    };

    // Plugin: valores ao lado das barras
    const rotulosBarras = {
        id: "rotulosBarras",

        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            const meta = chart.getDatasetMeta(0);
            const valores = chart.data.datasets[0].data;

            ctx.save();
            ctx.font = "bold 11px Poppins, sans-serif";
            ctx.fillStyle = "#173B59";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";

            meta.data.forEach((barra, i) => {
                const valor = Number(valores[i] || 0);

                ctx.fillText(
                    valor.toLocaleString("pt-BR"),
                    barra.x + 8,
                    barra.y
                );
            });

            ctx.restore();
        }
    };

    // GRÁFICO 1 — DISTRIBUIÇÃO POR MODALIDADE
    chartModalidade = new Chart($("chartModalidade"), {
        type: "doughnut",

        data: {
            labels: Object.keys(modalidades),

            datasets: [{
                data: Object.values(modalidades),
                backgroundColor: paleta,
                borderColor: "#FFFFFF",
                borderWidth: 2,
                hoverOffset: 5
            }]
        },

        plugins: [rotulosRosca, centroRosca],

        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: "62%",

            layout: {
                padding: 8
            },

            plugins: {
                legend: {
                    position: "bottom",

                    labels: {
                        usePointStyle: true,
                        pointStyle: "circle",
                        padding: 16,
                        color: "#64748B",
                        boxWidth: 8,
                        boxHeight: 8,
                        font: {
                            family: "Poppins",
                            size: 10
                        }
                    }
                },

                tooltip: {
                    backgroundColor: "#173B59",
                    padding: 12,
                    titleFont: {
                        family: "Poppins"
                    },
                    bodyFont: {
                        family: "Poppins"
                    },
                    callbacks: {
                        label(context) {
                            const total = context.dataset.data.reduce(
                                (a, b) => a + Number(b || 0), 0
                            );

                            const percentual = total
                                ? (context.raw / total) * 100
                                : 0;

                            return ` ${context.label}: ${context.raw} (${percentual.toFixed(1).replace(".", ",")}%)`;
                        }
                    }
                }
            }
        }
    });

    // GRÁFICO 2 — DISTRIBUIÇÃO POR ÁREA OU DURAÇÃO
    chartArea = new Chart($("chartArea"), {
        type: "bar",

        data: {
            labels: Object.keys(areas),

            datasets: [{
                label: aba === "pos"
                    ? "Cursos por área"
                    : "Cursos por duração",

                data: Object.values(areas),
                backgroundColor: "#1769AA",
                hoverBackgroundColor: "#2697C8",
                borderRadius: 7,
                borderSkipped: false,
                barThickness: 17,
                maxBarThickness: 22
            }]
        },

        plugins: [rotulosBarras],

        options: {
            indexAxis: "y",
            responsive: true,
            maintainAspectRatio: false,

            layout: {
                padding: {
                    right: 38,
                    left: 4
                }
            },

            plugins: {
                legend: {
                    display: false
                },

                tooltip: {
                    backgroundColor: "#173B59",
                    padding: 12,
                    titleFont: {
                        family: "Poppins"
                    },
                    bodyFont: {
                        family: "Poppins"
                    },
                    callbacks: {
                        label: context =>
                            ` ${context.raw} curso(s)`
                    }
                }
            },

            scales: {
                x: {
                    beginAtZero: true,

                    border: {
                        display: false
                    },

                    grid: {
                        color: "#E8EEF4",
                        drawTicks: false
                    },

                    ticks: {
                        precision: 0,
                        color: "#718096",
                        font: {
                            family: "Poppins",
                            size: 10
                        },
                        padding: 8
                    }
                },

                y: {
                    border: {
                        display: false
                    },

                    grid: {
                        display: false
                    },

                    ticks: {
                        color: "#64748B",
                        font: {
                            family: "Poppins",
                            size: 10
                        },
                        padding: 8
                    }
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
                "Modalidade": normalizarModalidade(x.modalidade),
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
