
import { auth, db } from "./firebase-config.js";

import {
    collection,
    getDocs,
    getDoc,
    doc,
    addDoc,
    updateDoc,
    serverTimestamp,
    writeBatch,
    limit,
    query
} from "https://www.gstatic.com/firebasejs/12.2.1/firebase-firestore.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.2.1/firebase-auth.js";

// ELEMENTOS DA TELA

const inputArquivo = document.getElementById("arquivoBaseAlunos");
const btnSelecionar = document.getElementById("btnSelecionarArquivo");
const nomeArquivo = document.getElementById("nomeArquivoBase");
const status = document.getElementById("statusImportacaoBase");
const resumo = document.getElementById("resumoImportacaoBase");
const secaoPrevia = document.getElementById("secaoPreviaBase");
const btnSair = document.getElementById("btnSair");
const btnImportar = document.getElementById("btnImportarBase");

let linhasPlanilhaAtual = [];



// CONTROLE DE ACESSO À BASE DE ALUNOS

let usuarioAtual = null;
let ehAdministrador = false;

const cardImportacao = document.getElementById("cardImportacaoBase");

onAuthStateChanged(auth, async (user) => {

    if (!user) {
        window.location.href = "index.html";
        return;
    }

    try {

        usuarioAtual = user;

        // Buscar cadastro de acesso pelo UID
        const referenciaAcesso = doc(
            db,
            "acessos_base_alunos",
            user.uid
        );

        const resultadoAcesso = await getDoc(referenciaAcesso);

        if (!resultadoAcesso.exists()) {
            atualizarStatus(
                "Você não possui autorização para acessar a Base de Alunos.",
                "erro"
            );
            return;
        }

        const acesso = resultadoAcesso.data();

        if (acesso.ativo !== true) {
            atualizarStatus(
                "Seu acesso à Base de Alunos está inativo.",
                "erro"
            );
            return;
        }

        ehAdministrador = acesso.perfil === "administrador";

        // Somente administradores visualizam a importação
        if (cardImportacao) {
            cardImportacao.hidden = !ehAdministrador;
        }

        console.log(
            ehAdministrador
                ? "Acesso administrativo à Base de Alunos."
                : "Acesso de consulta à Base de Alunos."
        );

        await carregarDashboard();

    } catch (erro) {

        console.error("Erro ao validar acesso:", erro);

        atualizarStatus(
            "Não foi possível validar seu acesso. Entre novamente no CPE.",
            "erro"
        );

    }

});


// SAIR DO SISTEMA

if (btnSair) {

    btnSair.addEventListener("click", async () => {

        await signOut(auth);

        window.location.href = "index.html";

    });

}

// ABRIR SELETOR DE ARQUIVO

btnSelecionar.addEventListener("click", () => {

    inputArquivo.click();

});

// LER ARQUIVO

inputArquivo.addEventListener("change", processarArquivo);


// ATUALIZAR MENSAGEM

function atualizarStatus(mensagem, tipo = "") {

    status.textContent = mensagem;

    status.className = `base-alunos-status ${tipo}`.trim();

}


// NORMALIZAR TEXTO

function normalizarTexto(valor) {

    return String(valor ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();

}


// LOCALIZAR COLUNA DE PERÍODO


function localizarColunaPeriodo(colunas) {

    return colunas.find(coluna => {

        const nome = normalizarTexto(coluna);

        return nome === "codperlet";

    });

}



// IDENTIFICAR REGISTROS DE 2026

function registroEhDe2026(valor) {

    if (valor === null || valor === undefined || valor === "") {
        return false;
    }

    const texto = String(valor).trim();

    return /(^|\D)2026(\D|$)/.test(texto);

}


function normalizarCampo(valor) {
    return String(valor ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toUpperCase();
}

function identificarDuplicidades(linhas) {

    const contagem = new Map();

    linhas.forEach(linha => {

        const cpf = String(linha.CPF ?? "")
            .replace(/\D/g, "");

        const curso = normalizarCampo(linha.CURSO);
        const periodo = normalizarCampo(linha.CODPERLET);

        if (!cpf || !curso || !periodo) return;

        const chave = `${cpf}|${curso}|${periodo}`;

        contagem.set(chave, (contagem.get(chave) || 0) + 1);

    });

    return [...contagem.values()]
        .filter(quantidade => quantidade > 1)
        .length;
}



// PROCESSAR ARQUIVO EXCEL

async function processarArquivo(evento) {

    const arquivo = evento.target.files?.[0];

    if (!arquivo) return;

    nomeArquivo.textContent = `Arquivo selecionado: ${arquivo.name}`;

    resumo.hidden = true;

    secaoPrevia.hidden = true;

    atualizarStatus("Lendo e validando a planilha...");

    try {

        if (!window.XLSX) {

            throw new Error(
                "A biblioteca de leitura do Excel não carregou. Atualize a página e tente novamente."
            );

        }

        const dados = await arquivo.arrayBuffer();

        const workbook = XLSX.read(dados, {
            type: "array",
            cellDates: true
        });

        const primeiraAba = workbook.SheetNames[0];

        if (!primeiraAba) {

            throw new Error("A planilha não possui abas para leitura.");

        }

        const linhas = XLSX.utils.sheet_to_json(
            workbook.Sheets[primeiraAba],
            {
                defval: "",
                raw: false
            }
        );

        if (!linhas.length) {

            throw new Error("Não encontrei registros na primeira aba da planilha.");

        }

        const colunas = Object.keys(linhas[0]);
        linhasPlanilhaAtual = linhas;

        const colunaPeriodo = localizarColunaPeriodo(colunas);

        if (!colunaPeriodo) {

            throw new Error(
                "Não identifiquei uma coluna de período/semestre. Confira o cabeçalho da planilha."
            );

        }

        const registros2026 = linhas.filter(linha => {

            return registroEhDe2026(linha[colunaPeriodo]);

        });

        // ATUALIZAR INDICADORES

        document.getElementById("totalLinhasBase").textContent =
            linhas.length.toLocaleString("pt-BR");

        document.getElementById("total2026Base").textContent =
            registros2026.length.toLocaleString("pt-BR");

        document.getElementById("totalColunasBase").textContent =
            colunas.length.toLocaleString("pt-BR");

        const totalDuplicados = identificarDuplicidades(linhas);

document.getElementById("totalDuplicadosBase").textContent =
    totalDuplicados.toLocaleString("pt-BR");

        resumo.hidden = false;


        // MONTAR TABELA DE PRÉVIA

        const cabecalho = document.getElementById("cabecalhoPreviaBase");

        const corpo = document.getElementById("corpoPreviaBase");

        cabecalho.innerHTML = "";

        corpo.innerHTML = "";


        // MOSTRAR ATÉ 7 COLUNAS

        const colunasPrevia = colunas.slice(0, 7);

        const trCabecalho = document.createElement("tr");

        colunasPrevia.forEach(coluna => {

            const th = document.createElement("th");

            th.textContent = coluna;

            trCabecalho.appendChild(th);

        });

        cabecalho.appendChild(trCabecalho);


        // MOSTRAR ATÉ 15 REGISTROS

        linhas.slice(0, 15).forEach(registro => {
            const tr = document.createElement("tr");

            colunasPrevia.forEach(coluna => {

                const td = document.createElement("td");

                td.textContent = String(registro[coluna] ?? "");

                tr.appendChild(td);

            });

            corpo.appendChild(tr);

        });


        // MENSAGEM DA PRÉVIA

        document.getElementById("mensagemPreviaBase").textContent =
    `Exibindo até 15 dos ${linhas.length.toLocaleString("pt-BR")} registros da planilha. Foram identificados ${registros2026.length.toLocaleString("pt-BR")} registros de 2026. Coluna utilizada: ${colunaPeriodo}.`;


        secaoPrevia.hidden = false;

        if (btnImportar) {
    btnImportar.hidden = !ehAdministrador;
}

        atualizarStatus(
            "Planilha lida com sucesso. Nenhum dado foi enviado ao Firebase.",
            "sucesso"
        );

    } catch (erro) {

        console.error("Erro ao ler a base de alunos:", erro);

        atualizarStatus(
            erro.message || "Não foi possível ler a planilha.",
            "erro"
        );

    }

}
async function testarConexaoFirestore() {

    try {

        const consulta = query(
            collection(db, "base_alunos"),
            limit(1)
        );

        await getDocs(consulta);

        console.log("Conexão com Firestore funcionando.");

    } catch (erro) {

        console.error("Erro na conexão com Firestore:", erro);

    }

}
testarConexaoFirestore();


// GERAR IDENTIFICADOR ACADÊMICO ESTÁVEL

function gerarHash(texto) {
    let hash = 14695981039346656037n;

    for (let i = 0; i < texto.length; i++) {
        hash ^= BigInt(texto.charCodeAt(i));
        hash = BigInt.asUintN(64, hash * 1099511628211n);
    }

    return hash.toString(16);
}



// IMPORTAR E SUBSTITUIR A BASE NO FIRESTORE

async function importarBaseFirestore() {

    if (!ehAdministrador || !usuarioAtual) {
        atualizarStatus(
            "Você não possui permissão para importar dados.",
            "erro"
        );
        return;
    }

    if (!linhasPlanilhaAtual.length) {
        atualizarStatus(
            "Selecione e valide uma planilha antes de importar.",
            "erro"
        );
        return;
    }

    btnImportar.disabled = true;

    const total = linhasPlanilhaAtual.length;
    const tamanhoLote = 400;

    let processados = 0;
    let removidos = 0;
    let historicoRef = null;

    try {

        atualizarStatus(
            "Validando os registros da nova base...",
            "sucesso"
        );

        // 1. PREPARAR OS REGISTROS E IDENTIFICADORES

        const ocorrencias = new Map();

        const registros = linhasPlanilhaAtual.map(linha => {

            const cpf = String(linha.CPF ?? "")
                .replace(/\D/g, "");

            const curso = normalizarCampo(linha.CURSO);
            const periodo = normalizarCampo(linha.CODPERLET);

            if (!cpf || !curso || !periodo) {
                throw new Error(
                    "Existem registros sem CPF, CURSO ou CODPERLET. Corrija a planilha antes de importar."
                );
            }

            const chave = `${cpf}|${curso}|${periodo}`;

            const ocorrencia = ocorrencias.get(chave) || 0;

            ocorrencias.set(chave, ocorrencia + 1);

            const identificador =
                `aluno_${gerarHash(chave)}_${ocorrencia}`;

            return {
                identificador,
                dados: {
                    ...linha,
                    _chaveAcademica: chave,
                    _ocorrenciaChave: ocorrencia,
                    _atualizadoEm: serverTimestamp()
                }
            };

        });

        // 2. CONSULTAR A BASE ATUAL

        atualizarStatus(
            "Consultando os registros atuais do Firebase...",
            "sucesso"
        );

        const consultaAnterior = await getDocs(
            collection(db, "base_alunos")
        );

        const documentosAntigos = consultaAnterior.docs;

        // 3. CONFIRMAR A SUBSTITUIÇÃO

        const confirmar = window.confirm(
            `ATENÇÃO: SUBSTITUIÇÃO COMPLETA DA BASE\n\n` +
            `Registros na base atual: ${documentosAntigos.length.toLocaleString("pt-BR")}\n` +
            `Registros na nova planilha: ${total.toLocaleString("pt-BR")}\n\n` +
            `A nova planilha será a base oficial. ` +
            `Os registros antigos que não estiverem na nova planilha serão excluídos.\n\n` +
            `Deseja continuar?`
        );

        if (!confirmar) {
            atualizarStatus(
                "Substituição cancelada. A base anterior foi mantida.",
                ""
            );
            return;
        }

        // 4. CRIAR HISTÓRICO

        historicoRef = await addDoc(
            collection(db, "historico_importacoes_alunos"),
            {
                arquivo: nomeArquivo.textContent,
                totalRegistros: total,
                registrosAntigos: documentosAntigos.length,
                processados: 0,
                removidos: 0,
                tipo: "substituição completa",
                status: "em andamento",
                usuario: usuarioAtual.email || "",
                usuarioUid: usuarioAtual.uid,
                iniciadoEm: serverTimestamp()
            }
        );

        // 5. GRAVAR A NOVA BASE

        atualizarStatus(
            "Gravando os registros da nova base...",
            "sucesso"
        );

        for (
            let inicio = 0;
            inicio < registros.length;
            inicio += tamanhoLote
        ) {

            const lote = writeBatch(db);

            const grupo = registros.slice(
                inicio,
                inicio + tamanhoLote
            );

            grupo.forEach(registro => {

                const referencia = doc(
                    db,
                    "base_alunos",
                    registro.identificador
                );

                lote.set(referencia, registro.dados);

            });

            await lote.commit();

            processados += grupo.length;

            atualizarStatus(
                `Gravando nova base: ${processados.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")} registros.`,
                "sucesso"
            );

            await updateDoc(historicoRef, {
                processados,
                atualizadoEm: serverTimestamp()
            });

        }

        // 6. IDENTIFICAR REGISTROS ANTIGOS QUE NÃO ESTÃO NA NOVA BASE

        const idsNovos = new Set(
            registros.map(registro => registro.identificador)
        );

        const documentosParaExcluir = documentosAntigos.filter(
            documento => !idsNovos.has(documento.id)
        );

        // 7. EXCLUIR REGISTROS ANTIGOS EM LOTES

        atualizarStatus(
            "Removendo registros que não existem mais na nova base...",
            "sucesso"
        );

        for (
            let inicio = 0;
            inicio < documentosParaExcluir.length;
            inicio += tamanhoLote
        ) {

            const lote = writeBatch(db);

            const grupo = documentosParaExcluir.slice(
                inicio,
                inicio + tamanhoLote
            );

            grupo.forEach(documento => {
                lote.delete(documento.ref);
            });

            await lote.commit();

            removidos += grupo.length;

            await updateDoc(historicoRef, {
                removidos,
                atualizadoEm: serverTimestamp()
            });

        }

        // 8. FINALIZAR HISTÓRICO

        await updateDoc(historicoRef, {
            status: "concluída",
            processados,
            removidos,
            totalFinal: total,
            finalizadoEm: serverTimestamp()
        });

        atualizarStatus(
            `Substituição concluída! ${processados.toLocaleString("pt-BR")} registros importados e ${removidos.toLocaleString("pt-BR")} registros antigos removidos.`,
            "sucesso"
        );

        console.log("Substituição da base concluída:", {
            registrosImportados: processados,
            registrosRemovidos: removidos,
            historico: historicoRef.id
        });

        // Atualizar o dashboard com a nova base
        await carregarDashboard();

    } catch (erro) {

        console.error("Erro na substituição da base:", erro);

        if (historicoRef) {

            try {

                await updateDoc(historicoRef, {
                    status: "erro ou parcial",
                    processados,
                    removidos,
                    mensagemErro: erro.message,
                    finalizadoEm: serverTimestamp()
                });

            } catch (erroHistorico) {

                console.error(
                    "Não foi possível atualizar o histórico:",
                    erroHistorico
                );

            }

        }

        atualizarStatus(
            `Falha na substituição. Importados: ${processados}. Removidos: ${removidos}. Erro: ${erro.message}`,
            "erro"
        );

    } finally {

        btnImportar.disabled = false;

    }

}

// EVENTO DO BOTÃO

if (btnImportar) {
    btnImportar.addEventListener(
        "click",
        importarBaseFirestore
    );
}

// ==========================================
// DASHBOARD DA BASE DE ALUNOS
// ==========================================

let graficosDashboard = {};

let atualizarGraficosFiltrados = null;

// BASE E FILTROS INTERATIVOS DO DASHBOARD

let alunosDashboard = [];

// ==========================================
// FILTROS INTERATIVOS DA BASE DE ALUNOS
// ==========================================

let filtrosInterativosAlunos = {
    curso: [],
    situacao: [],
    periodo: [],
    sexo: [],
    faixaEtaria: [],
    estado: []
};

// Configuração dos filtros HTML
const configuracaoFiltrosAlunos = {
    curso: { id: "filtroCurso", campo: "CURSO" },
    situacao: { id: "filtroSituacao", campo: "STATUSCURSO" },
    periodo: { id: "filtroPeriodo", campo: "CODPERLET" },
    sexo: { id: "filtroSexo", campo: "SEXO" },
    faixaEtaria: { id: "filtroFaixaEtaria" },
    estado: { id: "filtroEstado", campo: "ESTADO" }
};


// IDENTIFICAR FAIXA ETÁRIA
function identificarFaixaEtaria(aluno) {

    const idade = Number(aluno.IDADE);

    if (!Number.isFinite(idade) || idade <= 0) {
        return "Sem informação";
    }

    if (idade <= 20) return "Até 20 anos";
    if (idade <= 30) return "21 a 30 anos";
    if (idade <= 40) return "31 a 40 anos";
    if (idade <= 50) return "41 a 50 anos";

    return "Acima de 50 anos";
}


// OBTER ALUNOS FILTRADOS
function obterAlunosFiltrados() {

    return alunosDashboard.filter(aluno => {

        const valores = {
            curso: normalizarCampo(aluno.CURSO) || "SEM INFORMAÇÃO",
            situacao: normalizarCampo(aluno.STATUSCURSO) || "SEM INFORMAÇÃO",
            periodo: normalizarCampo(aluno.CODPERLET) || "SEM INFORMAÇÃO",
            sexo: normalizarCampo(aluno.SEXO) || "SEM INFORMAÇÃO",
            faixaEtaria: identificarFaixaEtaria(aluno),
            estado: normalizarCampo(aluno.ESTADO) || "SEM INFORMAÇÃO"
        };

        return Object.keys(filtrosInterativosAlunos).every(tipo => {

            const selecionados = filtrosInterativosAlunos[tipo];

            return selecionados.length === 0 ||
                selecionados.includes(valores[tipo]);

        });

    });

}


// ==========================================
// EXPORTAR ALUNOS FILTRADOS PARA EXCEL
// ==========================================

function exportarAlunosExcel() {

    if (!window.XLSX) {
        alert("A biblioteca Excel não foi carregada. Atualize a página.");
        return;
    }

    // Recuperar exatamente os registros filtrados no dashboard
    const alunosFiltrados = obterAlunosFiltrados();

    if (!alunosFiltrados.length) {
        alert("Não existem registros para exportar com os filtros selecionados.");
        return;
    }

    // Preparar dados para exportação
    const dadosExportacao = alunosFiltrados.map(aluno => {

        const registro = {};

        Object.entries(aluno).forEach(([campo, valor]) => {

            // Não exportar campos técnicos internos
            if (campo.startsWith("_")) return;

            registro[campo] = valor ?? "";

        });

        // Acrescentar a faixa etária calculada
        registro["FAIXA ETÁRIA"] = identificarFaixaEtaria(aluno);

        return registro;

    });

    // Criar planilha de alunos
    const planilha = XLSX.utils.json_to_sheet(dadosExportacao);

    // Ajustar largura das colunas
    const colunas = Object.keys(dadosExportacao[0]);

    planilha["!cols"] = colunas.map(coluna => ({
        wch: Math.min(
            Math.max(coluna.length + 5, 15),
            40
        )
    }));

    // Criar arquivo Excel
    const arquivo = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
        arquivo,
        planilha,
        "Alunos filtrados"
    );

    // Criar aba com os filtros utilizados
    const nomesFiltros = {
        curso: "Curso",
        situacao: "Situação acadêmica",
        periodo: "Período letivo",
        sexo: "Sexo",
        faixaEtaria: "Faixa etária",
        estado: "Estado"
    };

    const dadosFiltros = Object.entries(filtrosInterativosAlunos)
        .map(([tipo, valores]) => ({
            "Filtro": nomesFiltros[tipo],
            "Valores selecionados": valores.length
                ? valores.join("; ")
                : "Todos"
        }));

    const planilhaFiltros = XLSX.utils.json_to_sheet(dadosFiltros);

    XLSX.utils.book_append_sheet(
        arquivo,
        planilhaFiltros,
        "Filtros aplicados"
    );

    // Nome do arquivo com data da exportação
    const data = new Date().toLocaleDateString("pt-BR")
        .replace(/\//g, "-");

    const nomeArquivo = `Base_Alunos_Filtrada_${data}.xlsx`;

    XLSX.writeFile(arquivo, nomeArquivo);

    console.log(
        `${alunosFiltrados.length} registros exportados para Excel.`
    );

}


 // EVENTO DO BOTÃO EXPORTAR EXCEL

const btnExportarExcel = document.getElementById("btnExportarExcel");

if (btnExportarExcel) {
    btnExportarExcel.addEventListener(
        "click",
        exportarAlunosExcel
    );
}


// OBTER OPÇÕES DISPONÍVEIS
function obterOpcoesFiltro(tipo) {

    if (tipo === "faixaEtaria") {
        return [
            "Até 20 anos",
            "21 a 30 anos",
            "31 a 40 anos",
            "41 a 50 anos",
            "Acima de 50 anos",
            "Sem informação"
        ];
    }

    const campo = configuracaoFiltrosAlunos[tipo].campo;

    const valores = alunosDashboard.map(aluno =>
        normalizarCampo(aluno[campo]) || "SEM INFORMAÇÃO"
    );

    return [...new Set(valores)].sort((a, b) =>
        a.localeCompare(b, "pt-BR", {
            numeric: true,
            sensitivity: "base"
        })
    );

}


// ATUALIZAR RESUMO DOS FILTROS

function atualizarResumoFiltrosAlunos() {

    const resumo = document.getElementById("resumoFiltrosAlunos");

    const ativos = Object.entries(filtrosInterativosAlunos)
        .filter(([tipo, valores]) => valores.length > 0);

    if (!resumo) return;

    if (ativos.length === 0) {
        resumo.textContent = "Filtros selecionados aparecerão aqui.";
        return;
    }

    const nomes = {
        curso: "Curso",
        situacao: "Situação",
        periodo: "Período",
        sexo: "Sexo",
        faixaEtaria: "Faixa etária",
        estado: "Estado"
    };

    resumo.textContent = ativos.map(([tipo, valores]) =>
        `${nomes[tipo]}: ${valores.join(", ")}`
    ).join("  •  ");

}



// SINCRONIZAR FILTROS COM A TELA
function sincronizarControlesFiltros() {
    Object.entries(configuracaoFiltrosAlunos).forEach(([tipo, config]) => {

        const select = document.getElementById(config.id);
        const container = document.querySelector(
            `.filtro-multiselect[data-filtro="${tipo}"]`
        );

        if (!select || !container) return;

        const selecionados = filtrosInterativosAlunos[tipo];

        // Sincronizar select oculto
        Array.from(select.options).forEach(option => {
            option.selected = selecionados.includes(option.value);
        });

        // Atualizar caixas de seleção do menu
        container.querySelectorAll(".filtro-multiselect-opcao input")
            .forEach(checkbox => {
                checkbox.checked = selecionados.includes(checkbox.value);
            });

        // Atualizar texto do campo
        const texto = container.querySelector(".filtro-selecionados");

        if (texto) {
            texto.textContent = selecionados.length
                ? selecionados.length === 1
                    ? selecionados[0]
                    : `${selecionados.length} opções selecionadas`
                : "Todos";
        }

    });

    atualizarResumoFiltrosAlunos();

}


function criarMenuMultiselect(tipo, select) {

    const container = document.querySelector(
        `.filtro-multiselect[data-filtro="${tipo}"]`
    );

    if (!container) return;

    container.innerHTML = "";

    // BOTÃO PRINCIPAL
    const trigger = document.createElement("button");

    trigger.type = "button";
    trigger.className = "filtro-multiselect-trigger";

    trigger.innerHTML = `
        <span class="filtro-selecionados">Todos</span>
        <i class="fa-solid fa-chevron-down"></i>
    `;

    // MENU
    const menu = document.createElement("div");
    menu.className = "filtro-multiselect-menu";

    // CAMPO DE PESQUISA
    const busca = document.createElement("input");

    busca.type = "text";
    busca.className = "filtro-multiselect-busca";
    busca.placeholder = "Pesquisar opção...";

    // LISTA DE OPÇÕES
    const lista = document.createElement("div");
    lista.className = "filtro-multiselect-opcoes";

    Array.from(select.options).forEach(option => {

        const item = document.createElement("label");
        item.className = "filtro-multiselect-opcao";

        const checkbox = document.createElement("input");

        checkbox.type = "checkbox";
        checkbox.value = option.value;

        const texto = document.createElement("span");
        texto.textContent = option.textContent;

        checkbox.addEventListener("change", () => {

            const selecionados = filtrosInterativosAlunos[tipo];

            if (checkbox.checked) {

                if (!selecionados.includes(checkbox.value)) {
                    selecionados.push(checkbox.value);
                }

            } else {

                const indice = selecionados.indexOf(checkbox.value);

                if (indice >= 0) {
                    selecionados.splice(indice, 1);
                }

            }

            sincronizarControlesFiltros();
            atualizarGraficosFiltrados();

        });

        item.appendChild(checkbox);
        item.appendChild(texto);

        lista.appendChild(item);

    });

    // PESQUISA DAS OPÇÕES
    busca.addEventListener("input", () => {

        const termo = normalizarCampo(busca.value);

        lista.querySelectorAll(".filtro-multiselect-opcao")
            .forEach(item => {

                const texto = normalizarCampo(item.textContent);

                item.style.display = texto.includes(termo)
                    ? "flex"
                    : "none";

            });

    });

    // ABRIR E FECHAR
    trigger.addEventListener("click", () => {

        const estavaAberto = container.classList.contains("aberto");

        document.querySelectorAll(".filtro-multiselect.aberto")
            .forEach(item => item.classList.remove("aberto"));

        if (!estavaAberto) {
            container.classList.add("aberto");
            busca.value = "";
            busca.dispatchEvent(new Event("input"));
            busca.focus();
        }

    });

    menu.appendChild(busca);
    menu.appendChild(lista);

    container.appendChild(trigger);
    container.appendChild(menu);

}


// INICIALIZAR OS FILTROS

function inicializarFiltrosDashboard() {

    Object.entries(configuracaoFiltrosAlunos).forEach(([tipo, config]) => {

        const select = document.getElementById(config.id);

        if (!select) return;

        select.innerHTML = "";

        // CARREGAR OPÇÕES
        obterOpcoesFiltro(tipo).forEach(valor => {

            const option = document.createElement("option");

            option.value = valor;
            option.textContent = valor;

            select.appendChild(option);

        });

        // CRIAR MENU PERSONALIZADO
        criarMenuMultiselect(tipo, select);

    });

    // FECHAR MENUS AO CLICAR FORA
    if (!document.body.dataset.filtrosCliqueExterno) {

        document.body.dataset.filtrosCliqueExterno = "true";

        document.addEventListener("click", evento => {

            if (!evento.target.closest(".filtro-multiselect")) {

                document.querySelectorAll(".filtro-multiselect.aberto")
                    .forEach(item => item.classList.remove("aberto"));

            }

        });

    }

    const btnLimpar = document.getElementById("btnLimparFiltros");

    if (btnLimpar && !btnLimpar.dataset.eventoConfigurado) {

        btnLimpar.dataset.eventoConfigurado = "true";

        btnLimpar.addEventListener(
            "click",
            limparFiltrosInterativosAlunos
        );

    }

    sincronizarControlesFiltros();

}



// ALTERNAR FILTRO PELOS GRÁFICOS E MAPA
function alternarFiltroInterativoAlunos(tipo, valor) {

    if (!(tipo in filtrosInterativosAlunos)) return;

    const selecionados = filtrosInterativosAlunos[tipo];

    const indice = selecionados.indexOf(valor);

    if (indice >= 0) {
        selecionados.splice(indice, 1);
    } else {
        selecionados.push(valor);
    }

    sincronizarControlesFiltros();

    return obterAlunosFiltrados();

}


// LIMPAR TODOS OS FILTROS
function limparFiltrosInterativosAlunos() {

    Object.keys(filtrosInterativosAlunos).forEach(tipo => {
        filtrosInterativosAlunos[tipo] = [];
    });

    sincronizarControlesFiltros();

    atualizarGraficosFiltrados();

}


// ATUALIZAR INDICADORES
function atualizarKPIsFiltrados(alunos) {

    const contar = situacao =>
        alunos.filter(aluno =>
            normalizarCampo(aluno.STATUSCURSO) === situacao
        ).length;

    document.getElementById("kpiTotalAlunos").textContent =
        alunos.length.toLocaleString("pt-BR");

    document.getElementById("kpiConcluintes").textContent =
        contar("CONCLUINTE").toLocaleString("pt-BR");

    document.getElementById("kpiMatriculados").textContent =
        contar("MATRICULADO").toLocaleString("pt-BR");

    document.getElementById("kpiReprovados").textContent =
        contar("REPROVADO").toLocaleString("pt-BR");

    document.getElementById("kpiTrancados").textContent =
        contar("TRANCADO").toLocaleString("pt-BR");

    document.getElementById("kpiPreMatriculados").textContent =
        contar("PRE-MATRICULADO").toLocaleString("pt-BR");

}
// ==========================================
// MAPA INTERATIVO DO BRASIL
// ==========================================

let mapaEstados = null;
let camadaEstados = null;

async function renderizarMapaEstados(dadosEstados) {

    const elemento = document.getElementById("mapaBrasil");

    if (!elemento || !window.L) {
        console.error("Elemento do mapa ou Leaflet não encontrado.");
        return;
    }

    const urlGeoJSON =
        "https://cdn.jsdelivr.net/gh/henriquemalvar/br-geojson@main/dist/estados.geojson";

    try {

        const resposta = await fetch(urlGeoJSON);

        if (!resposta.ok) {
            throw new Error("Não foi possível carregar os estados brasileiros.");
        }

        const geojson = await resposta.json();

        // Converter siglas e nomes para facilitar a identificação
        const nomesEstados = {
            AC: "ACRE",
            AL: "ALAGOAS",
            AP: "AMAPA",
            AM: "AMAZONAS",
            BA: "BAHIA",
            CE: "CEARA",
            DF: "DISTRITO FEDERAL",
            ES: "ESPIRITO SANTO",
            GO: "GOIAS",
            MA: "MARANHAO",
            MT: "MATO GROSSO",
            MS: "MATO GROSSO DO SUL",
            MG: "MINAS GERAIS",
            PA: "PARA",
            PB: "PARAIBA",
            PR: "PARANA",
            PE: "PERNAMBUCO",
            PI: "PIAUI",
            RJ: "RIO DE JANEIRO",
            RN: "RIO GRANDE DO NORTE",
            RS: "RIO GRANDE DO SUL",
            RO: "RONDONIA",
            RR: "RORAIMA",
            SC: "SANTA CATARINA",
            SP: "SAO PAULO",
            SE: "SERGIPE",
            TO: "TOCANTINS"
        };

        const normalizar = valor =>
            String(valor || "")
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .trim()
                .toUpperCase();

        // Associar quantidade de alunos a cada UF
        const totaisPorEstado = {};

        Object.entries(dadosEstados).forEach(([estado, quantidade]) => {

            const chave = normalizar(estado);

            const sigla = Object.keys(nomesEstados).find(uf =>
                uf === chave || nomesEstados[uf] === chave
            );

            if (sigla) {
                totaisPorEstado[sigla] =
                    (totaisPorEstado[sigla] || 0) + quantidade;
            }

        });

        const maiorTotal = Math.max(
            1,
            ...Object.values(totaisPorEstado)
        );

        // Intensidade de azul conforme quantidade de alunos
        function corPorQuantidade(valor) {

            const intensidade = valor / maiorTotal;

            if (valor === 0) return "#E8F1F8";
            if (intensidade <= 0.20) return "#C5DDF0";
            if (intensidade <= 0.40) return "#91BCE0";
            if (intensidade <= 0.60) return "#5597C9";
            if (intensidade <= 0.80) return "#1769AA";

            return "#003B71";
        }

        // Criar mapa apenas uma vez
        if (!mapaEstados) {

            mapaEstados = L.map("mapaBrasil", {
                zoomControl: false,
                scrollWheelZoom: false,
                dragging: true,
                doubleClickZoom: false,
                attributionControl: true
            });

            L.control.zoom({
                position: "bottomright"
            }).addTo(mapaEstados);

        }

        // Remover camada anterior ao atualizar os dados
        if (camadaEstados) {
            mapaEstados.removeLayer(camadaEstados);
        }

        camadaEstados = L.geoJSON(geojson, {

            style: function(feature) {

                const propriedades = feature.properties || {};

                const uf = normalizar(propriedades.sigla);
                const total = totaisPorEstado[uf] || 0;

                return {
                    fillColor: corPorQuantidade(total),
                    weight: 1.5,
                    opacity: 1,
                    color: "#FFFFFF",
                    fillOpacity: 1
                };

            },

            onEachFeature: function(feature, layer) {

                const propriedades = feature.properties || {};

                const uf = normalizar(propriedades.sigla);
                const nome = propriedades.nome || nomesEstados[uf] || uf;
                const total = totaisPorEstado[uf] || 0;

                layer.bindTooltip(
                    `<strong>${nome}</strong><br>
                    ${total.toLocaleString("pt-BR")} alunos`,
                    {
                        sticky: true,
                        direction: "top",
                        className: "tooltip-mapa-senai"
                    }
                );

layer.on({
    mouseover: function(evento) {
        evento.target.setStyle({
            weight: 3,
            color: "#F5A623",
            fillOpacity: 1
        });
    },

    mouseout: function() {
        camadaEstados.resetStyle(layer);
    },

    click: async function() {
        alternarFiltroInterativoAlunos("estado", uf);
        await atualizarGraficosFiltrados();

        const alunosFiltrados = obterAlunosFiltrados();

        console.log("Estado selecionado:", uf);
        console.log(
            "Total de alunos após o filtro:",
            alunosFiltrados.length
        );
    }
});
            }

        }).addTo(mapaEstados);

        mapaEstados.fitBounds(camadaEstados.getBounds(), {
    padding: [0, 0]
});

mapaEstados.setZoom(mapaEstados.getZoom() + 0.5);

        setTimeout(() => mapaEstados.invalidateSize(), 200);

    } catch (erro) {

        console.error("Erro ao renderizar mapa:", erro);

        elemento.innerHTML =
            '<p style="padding:30px;color:#64748b;text-align:center;">Não foi possível carregar o mapa. Verifique sua conexão.</p>';

    }

}


async function carregarDashboard() {

    const dashboard = document.getElementById("dashboardAlunos");

    try {

        atualizarStatus("Carregando indicadores da Base de Alunos...");

        // Buscar os registros existentes no Firestore
        const consulta = await getDocs(
            collection(db, "base_alunos")
        );

        alunosDashboard = consulta.docs.map(
    documento => documento.data()
);

const alunos = alunosDashboard;

        if (!alunos.length) {
            atualizarStatus("A coleção ainda não possui registros.", "erro");
            return;
        }

        // Inicializar filtros após carregar a base
inicializarFiltrosDashboard();

        // Normalizar situações
        const situacoes = alunos.map(aluno =>
            normalizarCampo(aluno.STATUSCURSO)
        );

        const contarSituacao = (termo) =>
            situacoes.filter(situacao => situacao === termo).length;

        // Atualizar indicadores
        document.getElementById("kpiTotalAlunos").textContent =
            alunos.length.toLocaleString("pt-BR");

        document.getElementById("kpiConcluintes").textContent =
            contarSituacao("CONCLUINTE").toLocaleString("pt-BR");

        document.getElementById("kpiMatriculados").textContent =
            contarSituacao("MATRICULADO").toLocaleString("pt-BR");

        document.getElementById("kpiReprovados").textContent =
            contarSituacao("REPROVADO").toLocaleString("pt-BR");

        document.getElementById("kpiTrancados").textContent =
            contarSituacao("TRANCADO").toLocaleString("pt-BR");

        document.getElementById("kpiPreMatriculados").textContent =
            contarSituacao("PRE-MATRICULADO").toLocaleString("pt-BR");

        // Função para agrupar informações
       
function agrupar(campo, base = alunos) {

    const resultado = {};

    base.forEach(aluno => {

        const valor = normalizarCampo(aluno[campo]) || "SEM INFORMAÇÃO";

        resultado[valor] = (resultado[valor] || 0) + 1;

    });

    return resultado;
}


        // Cores dos gráficos
        const cores = [
            "#1769aa",
            "#2697c8",
            "#22a699",
            "#e5a13b",
            "#df6b75",
            "#8064a2",
            "#64748b",
            "#91b8d8",
            "#80b7a5",
            "#c18b61"
        ];

        // Função para criar ou atualizar gráficos
  

function criarGrafico(id, tipo, labels, valores, titulo) {

    const canvas = document.getElementById(id);

    if (!canvas || !window.Chart) return;

    if (graficosDashboard[id]) {
        graficosDashboard[id].destroy();
    }

    const graficoCursos = id === "graficoCursos";
    const graficoRosca = tipo === "doughnut" || tipo === "pie";

    const cores = [
        "#1769aa",
        "#2697c8",
        "#22a699",
        "#e5a13b",
        "#df6b75",
        "#8064a2",
        "#64748b",
        "#91b8d8",
        "#80b7a5",
        "#c18b61"
    ];

    graficosDashboard[id] = new Chart(canvas, {

        type: tipo,

        data: {
            labels,

            datasets: [{
                label: titulo,
                data: valores,

              backgroundColor: graficoRosca
    ? id === "graficoSexo"
        ? labels.map(label => {
            const sexo = normalizarCampo(label);

            if (sexo === "F" || sexo === "FEMININO") {
                return "#ec008c"; // Rosa feminino
            }

            if (sexo === "M" || sexo === "MASCULINO") {
                return "#2697c8"; // Azul masculino
            }

            return "#64748b";
        })
        : cores
    : graficoCursos
        ? "#1769aa"
        : "#2697c8",

                borderRadius: graficoRosca ? 0 : 6,
                borderWidth: graficoRosca ? 2 : 0,
                borderColor: "#ffffff"
            }]
        },

     
plugins: [{
    id: "rotulosGraficos",

    afterDatasetsDraw(chart) {

        const ctx = chart.ctx;

        // VALORES AO LADO DAS BARRAS - ALUNOS POR CURSO
        if (chart.canvas.id === "graficoCursos") {

            const dataset = chart.data.datasets[0];
            const meta = chart.getDatasetMeta(0);

            ctx.save();

            ctx.font = "bold 11px Poppins";
            ctx.fillStyle = "#123b5d";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";

            meta.data.forEach((barra, index) => {

                const valor = Number(dataset.data[index] || 0);

                const posicao = barra.getProps(["x", "y"], true);

                ctx.fillText(
                    valor.toLocaleString("pt-BR"),
                    posicao.x + 8,
                    posicao.y
                );

            });

            ctx.restore();
            return;
        }

        
// VALORES ACIMA DAS COLUNAS - EVOLUÇÃO POR PERÍODO
if (chart.canvas.id === "graficoPeriodos") {

    const dataset = chart.data.datasets[0];
    const meta = chart.getDatasetMeta(0);

    ctx.save();

    ctx.font = "bold 11px Poppins";
    ctx.fillStyle = "#123b5d";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    meta.data.forEach((coluna, index) => {

        const valor = Number(dataset.data[index] || 0);

        const posicao = coluna.getProps(["x", "y"], true);

        ctx.fillText(
            valor.toLocaleString("pt-BR"),
            posicao.x,
            posicao.y - 7
        );

    });

    ctx.restore();
    return;
}

        
// VALORES ACIMA DAS COLUNAS - FAIXA ETÁRIA
if (chart.canvas.id === "graficoIdade") {

    const dataset = chart.data.datasets[0];
    const meta = chart.getDatasetMeta(0);

    ctx.save();

    ctx.font = "bold 11px Poppins";
    ctx.fillStyle = "#123b5d";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    meta.data.forEach((coluna, index) => {

        const valor = Number(dataset.data[index] || 0);

        const posicao = coluna.getProps(["x", "y"], true);

        ctx.fillText(
            valor.toLocaleString("pt-BR"),
            posicao.x,
            posicao.y - 7
        );

    });

    ctx.restore();
    return;
}

        // PERCENTUAIS DO GRÁFICO DE SITUAÇÃO ACADÊMICA
       if (
    chart.canvas.id !== "graficoSituacao" &&
    chart.canvas.id !== "graficoSexo"
) return;

        const dataset = chart.data.datasets[0];
        const meta = chart.getDatasetMeta(0);

        const total = dataset.data.reduce(
            (soma, valor) => soma + Number(valor || 0),
            0
        );

        if (!total) return;

        ctx.save();

        ctx.font = "bold 12px Poppins";
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        meta.data.forEach((arco, index) => {

            const valor = Number(dataset.data[index] || 0);
            const percentual = (valor / total) * 100;

            if (percentual < 4.5) return;

            const propriedades = arco.getProps([
                "x",
                "y",
                "startAngle",
                "endAngle",
                "innerRadius",
                "outerRadius"
            ], true);

            const angulo = (
                propriedades.startAngle +
                propriedades.endAngle
            ) / 2;

            const raio = (
                propriedades.innerRadius +
                propriedades.outerRadius
            ) / 2;

            const x = propriedades.x + Math.cos(angulo) * raio;
            const y = propriedades.y + Math.sin(angulo) * raio;

            const texto = `${percentual.toFixed(1).replace(".", ",")}%`;

            ctx.fillText(texto, x, y);

        });

        
// TOTAL DE ALUNOS NO CENTRO DA ROSCA
const centro = meta.data[0].getProps(["x", "y"], true);

ctx.textAlign = "center";
ctx.textBaseline = "middle";

// Número total
ctx.font = "bold 21px Poppins";
ctx.fillStyle = "#123b5d";

ctx.fillText(
    total.toLocaleString("pt-BR"),
    centro.x,
    centro.y - 6
);

// Identificação abaixo do número
ctx.font = "9px Poppins";
ctx.fillStyle = "#64748b";

ctx.fillText(
    "ALUNOS",
    centro.x,
    centro.y + 14
);


        ctx.restore();
    }
}],


        options: {

            indexAxis: graficoCursos ? "y" : "x",

            responsive: true,
            maintainAspectRatio: false,

onClick: async function(evento, elementos, grafico) {
    if (!elementos.length) return;

    const indice = elementos[0].index;
    const valor = normalizarCampo(grafico.data.labels[indice]);
    const idGrafico = grafico.canvas.id;

   if (idGrafico === "graficoSituacao") {
    alternarFiltroInterativoAlunos("situacao", valor);
} else if (idGrafico === "graficoCursos") {
    alternarFiltroInterativoAlunos("curso", valor);
} else if (idGrafico === "graficoPeriodos") {
    alternarFiltroInterativoAlunos("periodo", valor);
} else if (idGrafico === "graficoSexo") {
    alternarFiltroInterativoAlunos("sexo", valor);
} else if (idGrafico === "graficoIdade") {
    alternarFiltroInterativoAlunos(
        "faixaEtaria",
        grafico.data.labels[indice]
    );
} else {
    return;
}

    await atualizarGraficosFiltrados();

    const alunosFiltrados = obterAlunosFiltrados();

    atualizarKPIsFiltrados(alunosFiltrados);
atualizarResumoFiltrosAlunos();

    console.log("Gráfico selecionado:", idGrafico);
    console.log("Filtro selecionado:", valor);
    console.log("Total de alunos após o filtro:", alunosFiltrados.length);
},

onHover: function(evento, elementos, grafico) {

    if (grafico.canvas.id !== "graficoSituacao") return;

    evento.native.target.style.cursor =
        elementos.length ? "pointer" : "default";
},

            layout: {
    padding: {
        right: graficoCursos ? 40 : 0
    }
},

            plugins: {

                legend: {
    display: graficoRosca,
    position: "bottom",
    labels: {
        usePointStyle: true,
        pointStyle: "circle",
        padding: 10,
        boxWidth: 7,
        boxHeight: 7,
        font: {
            family: "Poppins",
            size: 9
        }
    }
},

                tooltip: {
                    backgroundColor: "#123b5d",
                    padding: 12,
                    cornerRadius: 8,

                    callbacks: {
                        label: function(context) {
                            return ` ${context.label}: ${context.raw.toLocaleString("pt-BR")} alunos`;
                        }
                    }
                }
            },

            scales: graficoRosca ? {} : {

                x: {
                    beginAtZero: true,

                    grid: {
                        display: false
                    },

                    ticks: {
                        font: {
                            family: "Poppins",
                            size: 10
                        }
                    }
                },

                y: {
                    beginAtZero: true,

                    grid: {
                        color: "#edf1f5"
                    },

                    ticks: {
                        font: {
                            family: "Poppins",
                            size: 10
                        }
                    }
                }
            }
        }
    });
}

        // ATUALIZAR TODOS OS GRÁFICOS COM A BASE FILTRADA


atualizarGraficosFiltrados = async function() {

    const alunosFiltrados = obterAlunosFiltrados();

    console.log("Atualizando gráficos:", alunosFiltrados.length);

    // 1. Alunos por curso
    const cursos = Object.entries(agrupar("CURSO", alunosFiltrados))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

    criarGrafico(
        "graficoCursos",
        "bar",
        cursos.map(item => item[0]),
        cursos.map(item => item[1]),
        "Alunos"
    );

    // 2. Situação acadêmica
    const situacoes = agrupar("STATUSCURSO", alunosFiltrados);

    criarGrafico(
        "graficoSituacao",
        "doughnut",
        Object.keys(situacoes),
        Object.values(situacoes),
        "Registros"
    );

    // 3. Evolução por período
    const periodos = Object.entries(agrupar("CODPERLET", alunosFiltrados))
        .sort((a, b) => a[0].localeCompare(b[0], "pt-BR", {
            numeric: true
        }));

    criarGrafico(
        "graficoPeriodos",
        "bar",
        periodos.map(item => item[0]),
        periodos.map(item => item[1]),
        "Registros"
    );

    // 4. Distribuição por sexo
    const sexos = agrupar("SEXO", alunosFiltrados);

    document.getElementById("totalMasculino").textContent =
        Number(sexos["M"] || 0).toLocaleString("pt-BR");

    document.getElementById("totalFeminino").textContent =
        Number(sexos["F"] || 0).toLocaleString("pt-BR");

    criarGrafico(
        "graficoSexo",
        "doughnut",
        Object.keys(sexos),
        Object.values(sexos),
        "Alunos"
    );

    // 5. Faixa etária
    const faixas = {
        "Até 20 anos": 0,
        "21 a 30 anos": 0,
        "31 a 40 anos": 0,
        "41 a 50 anos": 0,
        "Acima de 50 anos": 0,
        "Sem informação": 0
    };

    alunosFiltrados.forEach(aluno => {
        faixas[identificarFaixaEtaria(aluno)]++;
    });

    criarGrafico(
        "graficoIdade",
        "bar",
        Object.keys(faixas),
        Object.values(faixas),
        "Alunos"
    );

    // 6. Atualizar mapa conforme os filtros selecionados
    const estadosFiltrados = agrupar("ESTADO", alunosFiltrados);

   await renderizarMapaEstados(estadosFiltrados);

};

        // 1. Alunos por curso - Top 10
        const cursos = Object.entries(agrupar("CURSO"))
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10);

        criarGrafico(
            "graficoCursos",
            "bar",
            cursos.map(item => item[0]),
            cursos.map(item => item[1]),
            "Alunos"
        );

        // 2. Situação acadêmica
        const dadosSituacao = agrupar("STATUSCURSO");

        criarGrafico(
            "graficoSituacao",
            "doughnut",
            Object.keys(dadosSituacao),
            Object.values(dadosSituacao),
            "Registros"
        );

        // 3. Evolução por período
        const periodos = Object.entries(agrupar("CODPERLET"))
            .sort((a, b) => a[0].localeCompare(b[0], "pt-BR", {
                numeric: true
            }));

        criarGrafico(
            "graficoPeriodos",
            "bar",
            periodos.map(item => item[0]),
            periodos.map(item => item[1]),
            "Registros"
        );

        
// 4. Distribuição por sexo
const sexos = agrupar("SEXO");

// Quantidade de alunos por sexo
const totalMasculino = Number(sexos["M"] || 0);
const totalFeminino = Number(sexos["F"] || 0);

// Atualizar indicadores na tela
document.getElementById("totalMasculino").textContent =
    totalMasculino.toLocaleString("pt-BR");

document.getElementById("totalFeminino").textContent =
    totalFeminino.toLocaleString("pt-BR");

// Criar gráfico de rosca
criarGrafico(
    "graficoSexo",
    "doughnut",
    Object.keys(sexos),
    Object.values(sexos),
    "Alunos"
);


        // 5. Faixa etária
        const faixas = {
            "Até 20 anos": 0,
            "21 a 30 anos": 0,
            "31 a 40 anos": 0,
            "41 a 50 anos": 0,
            "Acima de 50 anos": 0,
            "Sem informação": 0
        };

        alunos.forEach(aluno => {
            const idade = Number(aluno.IDADE);

            if (!Number.isFinite(idade) || idade <= 0) {
                faixas["Sem informação"]++;
            } else if (idade <= 20) {
                faixas["Até 20 anos"]++;
            } else if (idade <= 30) {
                faixas["21 a 30 anos"]++;
            } else if (idade <= 40) {
                faixas["31 a 40 anos"]++;
            } else if (idade <= 50) {
                faixas["41 a 50 anos"]++;
            } else {
                faixas["Acima de 50 anos"]++;
            }
        });

          criarGrafico(
    "graficoIdade",
    "bar",
    Object.keys(faixas),
    Object.values(faixas),
    "Alunos"
);
        // Exibir dashboard antes de renderizar o mapa
dashboard.hidden = false;

// 6. Distribuição geográfica por estado
const estados = agrupar("ESTADO");
await renderizarMapaEstados(estados);

        atualizarStatus(
            `Dashboard atualizado com ${alunos.length.toLocaleString("pt-BR")} registros.`,
            "sucesso"
        );

        console.log("Dashboard carregado:", alunos.length, "registros.");

    } catch (erro) {

        console.error("Erro ao carregar dashboard:", erro);

        atualizarStatus(
            "Não foi possível carregar os indicadores. Verifique a conexão e as permissões do Firestore.",
            "erro"
        );

    }

}


// BOTÃO ATUALIZAR DASHBOARD

const btnAtualizarDashboard = document.getElementById("btnAtualizarDashboard");

if (btnAtualizarDashboard) {
    btnAtualizarDashboard.addEventListener("click", carregarDashboard);
}

