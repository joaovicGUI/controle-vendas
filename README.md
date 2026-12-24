# Controle de Vendas de Roupas

Aplicativo simples para controlar vendas de roupas com pagamento via PIX, controle de pendências e relatórios.

## Funcionalidades

- Menu de navegação (botão ☰ no cabeçalho) com as abas: Vendas, Clientes e Relatórios
- Página inicial mostra apenas as Vendas
- Cadastro de clientes com nome e telefone
- Registro de vendas com valor e cliente
- Pagamentos parciais com **data** e **forma de pagamento** (PIX, dinheiro, cartão, transferência...), com histórico em cada venda
- Campo de **produto(s)** em cada venda
- **Pré-venda (reserva)**: marque ao criar a venda; ela fica fora dos totais até ser confirmada
- Status de venda: Pendente, Parcial ou Pago
- Barra de progresso visual em cada venda
- Filtro de vendas: Todas, Pendentes, Pagas ou Pré-vendas
- Relatórios: total a receber e devedores (todos os anos), além de vendido, recebido, gráfico e formas de pagamento por ano
- Estatísticas por cliente: número de compras, total gasto, pago e a receber
- Edição e exclusão de clientes e vendas
- Limpeza completa de dados
- Funciona 100% local (sem internet necessária)
- Backup por arquivo: exportar, compartilhar e restaurar os dados pela aba Backup, com senha opcional (criptografia AES-GCM)
- Backup no Google Drive: enviar, buscar e ver se há versão mais nova na nuvem (pasta "Backup Cristiane Lima")
- Aplicativo instalável (PWA): pode ser adicionado à tela inicial do celular e abre mesmo sem internet (precisa ser acessado por um endereço https, como o GitHub Pages)
- Dados salvos automaticamente no navegador

## Tecnologias

- HTML5
- CSS3
- JavaScript (vanilla)
- localStorage (armazenamento local do navegador)

## Estrutura do Projeto

```
controle-vendas/
├── index.html    # Interface principal
├── style.css     # Estilos visuais
├── app.js        # Lógica do aplicativo
└── README.md     # Este arquivo
```

## Como Usar Localmente

1. Faça o download dos arquivos: `index.html`, `style.css`, `app.js`
2. Coloque todos em uma mesma pasta
3. Abra o `index.html` em qualquer navegador (Chrome, Firefox, Edge, etc.)
4. Pronto! O app está funcionando.

## Navegação

O app tem três abas, acessíveis pelo botão ☰ no topo da página: **Vendas** (página inicial), **Clientes** e **Relatórios**.
Cada aba tem um endereço próprio (`#vendas`, `#clientes`, `#relatorios`), então o botão "voltar" do navegador e o F5 mantêm você na aba atual.

Para adicionar uma nova aba: crie uma `<section data-view="nome" hidden>` no `index.html`, um link `<a href="#nome" data-nav="nome">` no menu e inclua `'nome'` na lista `VIEWS` do `app.js`.

## Dicas de Uso

- **Clientes**: Cadastre primeiro, depois use o dropdown ao criar vendas
- **Vendas**: O número da venda é gerado automaticamente (formato: ANOMES####)
- **Pagamentos parciais**: Clique em "Registrar Pagamento", informe valor, data e forma de pagamento. A data não pode ser futura
- **Quitar Restante**: Abre o registro de pagamento já com o valor que falta
- **Corrigir um pagamento**: Abra "Pagamentos" no card da venda e remova o lançamento errado (✕); depois registre o correto
- **Pré-venda**: Marque "Pré-venda (reserva)" ao criar a venda. Ela aparece com um selo roxo, não entra em "A Receber"/"Recebido" e o sinal pago fica em "Pré-vendas" nos Relatórios. Clique em "Confirmar Venda" quando a compra se concretizar
- **Cancelar uma pré-venda**: Edite a venda e use Excluir (os pagamentos registrados nela também são apagados)
- **Excluir cliente**: As vendas ficam, mas perdem o vínculo com o cliente
- **Limpar dados**: Remove tudo do navegador (não tem desfazer)

## Formato dos dados

Cada venda guarda uma lista `payments` (`id`, `amount`, `date` no formato `AAAA-MM-DD`, `method`). O campo `amountPaid` continua sendo salvo e é sempre a soma dos pagamentos.
Vendas criadas em versões anteriores são convertidas automaticamente: o valor já pago vira um pagamento com data "Sem data" e forma "Não informado".

## Observações Importantes

- Os dados são salvos localmente no navegador (localStorage)
- Se limpar o cache/historico do navegador, os dados serão perdidos
- Para backup, exporte ou anote os dados importantes
- O app não requer servidor, banco de dados ou internet para funcionar localmente

## Suporte

Se tiver dúvidas, entre em contato ou crie uma issue no GitHub.
