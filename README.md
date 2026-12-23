# NexusHost

Aplicativo Android em Expo/React Native para gerenciar servidores da EnxadaHost por meio da Client API compatível com Pterodactyl.

## Recursos no código
- Armazenamento da Client API Key com Android SecureStore.
- Listagem de servidores com compatibilidade entre Pterodactyl 2.x (`GET /api/client/servers`) e 1.x (`GET /api/client`, fallback automático em HTTP 404).
- Ligar, parar e reiniciar servidores.
- Console em tempo real via WebSocket: autenticação, logs, status, renovação de token e comandos.
- Consulta periódica de recursos/status.
- Navegador de arquivos via Client API: listar pastas, ler e salvar texto, criar pastas e excluir itens.
- Editor de texto simples para configurações YAML, JSON, TXT e Properties.

## SFTP nativo: pendente por segurança
O gerenciador atual usa a API de arquivos do painel, não o protocolo SFTP. Isso já permite navegar, editar e salvar configurações de texto. O app pede somente a Client API Key para essa conexão.

Foram avaliadas duas rotas para SFTP nativo: `@automatalabs/react-native-ssh` tem verificação de host key, mas ainda não implementa SFTP; `@dylankenneally/react-native-ssh-sftp` implementa SFTP, mas sua própria documentação informa que não verifica nem fixa a host key, deixando a conexão vulnerável a ataque man-in-the-middle. Nenhuma foi adicionada. A opção Chilkat oferece SFTP e fingerprint de host, mas exige licença comercial; não foi incluída sem uma decisão explícita sobre licenciamento.

A EnxadaHost informa que o SFTP usa o host, usuário e porta exibidos em Configurações > Geral > Abrir SFTP e a mesma senha usada no painel. Portanto, SFTP não pode ser ativado apenas com a Client API Key. Para não solicitar a senha nem comprometer a segurança, essa função fica fora desta versão. Não compartilhe senhas ou chaves em issues ou no GitHub.

## Validação automática
O workflow **Validate NexusHost** roda em cada push e manualmente. Ele executa:
- instalação de dependências;
- verificação TypeScript;
- Expo Doctor.

Essas verificações não substituem um teste real com uma conta da EnxadaHost.

## Compilar APK
1. Configure o segredo `EXPO_TOKEN` em **Settings → Secrets and variables → Actions**.
2. Abra **Actions → Build Android APK → Run workflow**.
3. Baixe o artefato publicado na execução.

## Segurança
- Na tela inicial, informe somente a Client API Key da EnxadaHost (`ptlc_...`); o endereço do painel já está configurado.
- Nunca coloque a Client API Key da EnxadaHost ou o token Expo no código.
- A chave da EnxadaHost é armazenada no SecureStore do dispositivo.
- O app comunica-se diretamente com o painel, sem backend intermediário próprio.
- Exclusões de arquivos são permanentes; faça backup antes de apagar ou editar configurações importantes.
