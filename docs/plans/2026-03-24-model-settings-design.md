# Shared Model Service Settings Design

## Scope

- Store one shared ChatGPT/OpenAI-compatible model configuration for the whole system.
- Let users edit `baseUrl`, `model`, and `apiKey` from the settings page.
- Encrypt the API key before writing it to the database.
- Support a direct "test connection" flow before saving.

## Storage

- Add a singleton `ModelServiceConfig` table in Prisma.
- Persist `baseUrl`, `model`, encrypted API key, API key tail hint, and connection status metadata.
- Keep only one row with id `global`.

## Security

- Use `APP_CONFIG_SECRET` as the server-side master secret.
- Encrypt API keys with AES-256-GCM before database storage.
- Never return the API key plaintext to the browser.
- The settings form keeps the field masked and blocks copy/cut from the input element.

## Runtime Behavior

- `lib/openai.ts` reads the active model configuration from the database instead of `OPENAI_*`.
- Resume analysis uses the saved model name as the persisted `analysisModel`.
- The settings page can test current form values without saving them first.
- Saving re-validates the same config before persisting it.
