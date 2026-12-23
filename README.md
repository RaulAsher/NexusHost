# NexusHost

Aplicativo Android para gerenciar servidores Minecraft da Enxada Host usando a Client API compatível com Pterodactyl.

## Recursos implementados
- Armazenamento da Client API Key no Android SecureStore.
- Listagem dos servidores associados à conta.
- Ações de ligar, parar e reiniciar.
- Console em tempo real via WebSocket: autenticação, logs, status, renovação de token e envio de comandos.
- Navegador de arquivos via endpoints HTTP da Client API: listar diretórios, abrir arquivos de texto, salvar alterações, criar pastas e excluir itens.
- Editor de texto para arquivos de configuração como YAML, JSON, TXT e properties.

## Importante sobre SFTP
O navegador de arquivos usa a File Manager API do painel Pterodactyl, não o protocolo SFTP. Isso permite administrar arquivos sem abrir uma conexão SSH/SFTP separada. Uma conexão SFTP nativa exigiria uma biblioteca SSH compatível com React Native/Expo e as credenciais SFTP fornecidas pela hospedagem; ela não está incluída nesta versão.

## Compilar APK
1. Configure o segredo `EXPO_TOKEN` em **Settings → Secrets and variables → Actions**.
2. Abra **Actions → Build Android APK → Run workflow**.
3. O workflow solicita um APK ao Expo EAS e publica o arquivo como artefato da execução.

## Segurança
- Nunca coloque a Client API Key da Enxada Host ou o token do Expo no código ou no repositório.
- A chave da Enxada é armazenada no SecureStore do dispositivo.
- O app comunica-se diretamente com o painel; não usa backend intermediário próprio.

## Observações
A API Client precisa estar habilitada e a chave deve ter permissões para console, energia e arquivos. A compatibilidade dos endpoints depende da versão/configuração do painel da Enxada Host.
