# Controle de Vendas de Roupas

Aplicativo simples para controlar vendas de roupas com pagamento via PIX, controle de pendências e relatórios.

## Funcionalidades

- Menu de navegação (botão ☰ no cabeçalho) com as abas: Vendas, Clientes e Relatórios
- Página inicial mostra apenas as Vendas
- Cadastro de clientes com nome e telefone
- Registro de vendas com valor e cliente
- Pagamentos parciais (abater parte do valor)
- Status de venda: Pendente, Parcial ou Pago
- Barra de progresso visual em cada venda
- Filtro de vendas: Todas, Pendentes ou Pagas
- Relatórios: Total a Receber e Total Recebido
- Estatísticas por cliente: número de compras, total gasto, pago e a receber
- Edição e exclusão de clientes e vendas
- Limpeza completa de dados
- Funciona 100% local (sem internet necessária)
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
- **Pagamentos parciais**: Clique em "Registrar Pagamento" para abater parte do valor
- **Pago Total**: Marca a venda como completamente paga
- **Excluir cliente**: As vendas ficam, mas perdem o vínculo com o cliente
- **Limpar dados**: Remove tudo do navegador (não tem desfazer)

## Observações Importantes

- Os dados são salvos localmente no navegador (localStorage)
- Se limpar o cache/historico do navegador, os dados serão perdidos
- Para backup, exporte ou anote os dados importantes
- O app não requer servidor, banco de dados ou internet para funcionar localmente

## Suporte

Se tiver dúvidas, entre em contato ou crie uma issue no GitHub.
