# Fontes do Engineering Harness

As Skills locais foram copiadas dos diretórios oficiais indicados abaixo. Os arquivos auxiliares e referências incluídos em cada diretório foram preservados. O Graphify foi registrado com o instalador oficial para Codex em escopo de projeto.

| Skill | Repositório oficial | Revisão instalada | Versão do componente |
|---|---|---|---|
| Ponytail e cinco Skills complementares | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10` | 5.3.3 |
| Graphify | [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) | `02c27dc246cd7bc359d0f4acaf53a3fce595bc1e` | CLI `graphifyy` 0.9.120 |
| Reverse Engineer Site | [hamelsmu/reverse-eng-site-skill](https://github.com/hamelsmu/reverse-eng-site-skill) | `a46621aad8b356d8751bf0f6d20f2d41686cf321` | skill do repositório |
| Agent Browser | [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser) | `a67ba089fec5fbfec07346aebad11666463d9799` | CLI 0.45.0 |
| OpenAPI to MCP | [mcp-use/mcp-use](https://github.com/mcp-use/mcp-use) | `bc8fb6f30bdf026419f5b12d6984dc43be7d7653` | skill do repositório |
| MCP Builder | [anthropics/skills](https://github.com/anthropics/skills) | `e4bb5d960d87126ff3b3a8af1a104b7db67560ba` | skill do repositório |
| Vercel CLI | [vercel/vercel](https://github.com/vercel/vercel) | `155eacfa16840e68ae54bc50ee72fc8e16733857` | CLI 67.0.0 |
| Deployments CI/CD | [vercel/vercel-plugin](https://github.com/vercel/vercel-plugin) | `f9dd827b1b4cd806f6ea5cffae5c68de67674e87` | skill do repositório |
| Security Best Practices | [openai/skills](https://github.com/openai/skills) | `49f948faa9258a0c61caceaf225e179651397431` | skill do repositório |

## Ferramentas locais

- `graphifyy==0.9.120` está instalado em `.agents/tools/uv/graphifyy` e publica os comandos `graphify` e `graphify-mcp` em `.agents/tools/bin`.
- `agent-browser==0.45.0` e `vercel==67.0.0` estão fixados em `../tools/package.json` e `../tools/package-lock.json`.
- Os auxiliares MCP Builder usam um ambiente isolado em `../tools/mcp-builder/.venv`, com `anthropic==2.14.0` e `mcp==1.30.0` fixados em `../tools/mcp-builder/uv.lock`. O requisito oficial `mcp>=1.1.0` admite a série 2, mas o auxiliar oficial ainda importa `streamablehttp_client` da série 1; por isso o harness limita `mcp<2` e valida os imports.
- O plugin Ponytail 5.3.3 foi instalado e está habilitado no perfil isolado do Codex para fornecer hooks de sessão. O marketplace upstream está configurado para `main`; o checkout na revisão listada acima forneceu as Skills copiadas para este projeto.

## Validação de dependências

- Em 2026-11-26, `npm audit --prefix .agents/tools --omit=dev` encontrou 39 dependências com avisos na árvore da Vercel CLI 67.0.0: 17 moderados, 21 altos e 1 crítico (`tar`). Foram investigadas as versões 65.2.0 e 65.17.0; também apresentaram avisos altos e críticos. Não foi encontrado um downgrade compatível sem avisos. A versão atual foi mantida e o resultado deve ser reavaliado ao atualizar a CLI.
