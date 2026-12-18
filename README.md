# Controle de Vendas de Roupas

Aplicativo simples para controlar vendas de roupas com pagamento via PIX, controle de pendências e relatórios.

## Funcionalidades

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

## Como Publicar no GitHub (para usar no celular)

### Passo 1: Crie uma conta no GitHub
Acesse [github.com](https://github.com) e crie sua conta gratuita.

### Passo 2: Crie um novo repositório
1. Faça login no GitHub
2. Clique no ícone "+" no canto superior direito
3. Selecione "New repository"
4. Dê o nome: `controle-vendas`
5. Deixe como "Public" ou "Private"
6. NÃO marque "Add a README file" (já temos um)
7. Clique em "Create repository"

### Passo 3: Envie os arquivos
No GitHub, após criar o repositório:
1. Clique em "uploading an existing file"
2. Arraste os 3 arquivos (`index.html`, `style.css`, `app.js`) e o `README.md`
3. Clique em "Commit changes"

### Passo 4: Ative o GitHub Pages (opcional - para acessar por URL)
1. No seu repositório, vá em "Settings" (Configurações)
2. No menu esquerdo, clique em "Pages"
3. Em "Build and deployment", em "Branch", selecione "main" e clique em "Save"
4. Aguarde cerca de 1-2 minutos
5. Você receberá uma URL como: `https://seuusuario.github.io/controle-vendas/`
6. Essa URL pode ser acessada de qualquer celular ou computador

## Como Usar no Celular

### Opção 1: Via GitHub Pages (Recomendado)
Após publicar no GitHub Pages (passo 4 acima):
1. Abra o navegador do celular
2. Digite a URL que o GitHub forneceu
3. O app vai carregar normalmente
4. Você pode adicionar à tela inicial (ícone de compartilhar → "Adicionar à tela inicial")

### Opção 2: Arquivos locais no celular
1. Copie os 3 arquivos (`index.html`, `style.css`, `app.js`) para o celular
2. Use um app de navegador de arquivos para abrir o `index.html`
3. Ou envie por e-mail/WhatsApp e abra no navegador

### Opção 3: Via computador na mesma rede Wi-Fi
1. Abra o `index.html` no computador
2. No navegador do celular, digite o IP do computador seguido da porta (se estiver usando um servidor local)
3. Ou simplesmente use o GitHub Pages (mais simples)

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