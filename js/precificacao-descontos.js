import { auth } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.2.1/firebase-auth.js";

const $ = (id) => document.getElementById(id);

let cursos = [];
let anoAtual = "2027";

const nomesDescontos = {
    general: "Desconto geral",
    abit: "Desconto ABIT",
    blackFriday: "Black Friday"
};

const fmtMoney = (v) =>
    typeof v === "number" && Number.isFinite(v)
        ? v.toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL"
        })
        : "Não informado";

const fmtPct = (v) =>
    typeof v === "number" && Number.isFinite(v)
        ? `${(v * 100).toLocaleString("pt-BR", {
            maximumFractionDigits: 2
        })}%`
        : "Percentual não informado";


onAuthStateChanged(auth, async (user) => {

    if (!user) {
        window.location.href = "index.html";
        return;
    }

    $("usuarioLogado").textContent =
        user.displayName || user.email || "Usuário";

    try {

        const resp = await fetch(
            "data/precificacao-descontos.json",
            { cache: "no-store" }
        );

        if (!resp.ok) {
            throw new Error(
                "Não foi possível carregar a base de precificação."
            );
        }

        const dados = await resp.json();

        cursos = dados.courses || [];

        inicializar();

    } catch (e) {

        console.error(e);

        $("listaCursos").innerHTML = `
            <div class="prec-empty">
                Não foi possível carregar os dados de precificação.
                Atualize a página ou contate o administrador.
            </div>
        `;
    }

});


function inicializar() {

    const areas = [
        ...new Set(cursos.map(c => c.area))
    ].sort((a, b) => a.localeCompare(b, "pt-BR"));

    areas.forEach(area => {

        const option = document.createElement("option");

        option.value = area;
        option.textContent = area;

        $("fArea").appendChild(option);

    });

    $("kpiCursos").textContent = cursos.length;

    $("kpiAreas").textContent = areas.length;

    $("kpiExcluidos").textContent =
        cursos.filter(c => c.excluded).length;


    ["fBusca", "fArea", "fAno", "fStatus"].forEach(id => {

        $(id).addEventListener(
            id === "fBusca" ? "input" : "change",
            () => {
                anoAtual = $("fAno").value;
                render();
            }
        );

    });


    $("btnLimpar").addEventListener("click", () => {

        $("fBusca").value = "";
        $("fArea").value = "";
        $("fAno").value = "2027";
        $("fStatus").value = "ativos";

        anoAtual = "2027";

        render();

    });


    $("btnExportar").addEventListener("click", exportar);


    $("btnSair").addEventListener("click", async () => {

        await signOut(auth);

        window.location.href = "index.html";

    });


    render();

}


function filtrados() {

    const q = $("fBusca").value
        .trim()
        .toLocaleLowerCase("pt-BR");

    const area = $("fArea").value;

    const status = $("fStatus").value;


    return cursos.filter(c => {

        const okBusca =
            !q || c.course.toLocaleLowerCase("pt-BR").includes(q);

        const okArea =
            !area || c.area === area;

        const okStatus =
            status === "todos" ||
            (status === "excluidos" ? c.excluded : !c.excluded);

        return okBusca && okArea && okStatus;

    }).sort((a, b) =>
        a.course.localeCompare(b.course, "pt-BR")
    );

}


function render() {

    const ano = $("fAno").value;

    anoAtual = ano;

    $("tituloResultados").textContent =
        `Preços e descontos — ${ano}`;

    $("subtituloResultados").textContent =
        ano === "2027"
            ? "Ano em destaque. Valores conforme a planilha de referência."
            : "Consulta histórica conforme a planilha de referência.";

    $("destaqueAno").classList.toggle(
        "prec-year-2027",
        ano === "2027"
    );


    const dados = filtrados();

    $("contadorResultados").textContent =
        `${dados.length} curso(s)`;


    if (!dados.length) {

        $("listaCursos").innerHTML = `
            <div class="prec-empty">
                Nenhum curso encontrado para os filtros selecionados.
            </div>
        `;

        return;

    }


    $("listaCursos").innerHTML =
        dados.map(c => cardCurso(c, ano)).join("");

}


function cardCurso(c, ano) {

    const d = c.years?.[ano] || {};

    const status = c.excluded
        ? '<span class="prec-status excluido">Oferta excluída</span>'
        : '<span class="prec-status">Oferta não marcada como excluída</span>';

    const full = d.fullPrice;

    const fullInstall = d.fullInstallment;


    const discounts = Object.entries(d.discounts || {})
        .map(([key, v]) => `

            <div class="prec-discount">

                <span>${nomesDescontos[key] || key}</span>

                <strong>${fmtMoney(v.price)}</strong>

                <small>
                    ${fmtPct(v.percent)}

                    ${v.installment != null
                        ? `<br>${fmtMoney(v.installment)} / mês (24x)`
                        : ""
                    }
                </small>

            </div>

        `).join("");


    return `

        <article class="prec-course-card ${ano === "2027" ? "prec-year-2027" : ""}">

            <div class="prec-course-top">

                <div>

                    <span class="prec-course-area">
                        ${esc(c.area)}
                    </span>

                    <h4>${esc(c.course)}</h4>

                </div>

                ${status}

            </div>


            <div class="prec-main-price">

                <div>

                    <span>Valor cheio • ${ano}</span>

                    <strong>${fmtMoney(full)}</strong>

                </div>

                <small>

                    ${fullInstall != null
                        ? `${fmtMoney(fullInstall)}<br>em 24x`
                        : "Parcelamento não informado"
                    }

                </small>

            </div>


            ${discounts
                ? `<div class="prec-discounts">${discounts}</div>`
                : `<div class="prec-no-value">
                    Não há condições de desconto informadas para este curso/ano.
                   </div>`
            }

        </article>

    `;

}


function esc(v) {

    return String(v ?? "").replace(/[&<>"']/g, ch => ({

        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"

    }[ch]));

}


function exportar() {

    const rows = [];

    filtrados().forEach(c => {

        const d = c.years?.[anoAtual] || {};

        const row = {

            Área: c.area,

            Curso: c.course,

            Ano: anoAtual,

            Status: c.excluded
                ? "Oferta excluída"
                : "Não marcada como excluída",

            Valor_cheio: d.fullPrice ?? "",

            Parcela_24x_valor_cheio: d.fullInstallment ?? ""

        };


        for (const [key, label] of Object.entries(nomesDescontos)) {

            const x = d.discounts?.[key] || {};

            row[`${label}_percentual`] = x.percent ?? "";

            row[`${label}_valor`] = x.price ?? "";

            row[`${label}_parcela_24x`] = x.installment ?? "";

        }

        rows.push(row);

    });


    const header = Object.keys(
        rows[0] || {
            Área: "",
            Curso: "",
            Ano: ""
        }
    );


    const csv = [

        header.join(";"),

        ...rows.map(r =>
            header.map(k =>
                `"${String(r[k] ?? "").replace(/"/g, '""')}"`
            ).join(";")
        )

    ].join("\r\n");


    const blob = new Blob(
        ["\ufeff" + csv],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;

    a.download = `precificacao_descontos_${anoAtual}.csv`;

    a.click();

    URL.revokeObjectURL(url);

}
