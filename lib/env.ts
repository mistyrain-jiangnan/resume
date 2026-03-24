function normalizeEnvValue(value: string | undefined) {
  if (!value) {
    return value;
  }

  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

function getFirstEnvValue(names: string[]) {
  for (const name of names) {
    const value = normalizeEnvValue(process.env[name]);

    if (value) {
      return value;
    }
  }

  return undefined;
}

function requireAnyEnv(names: string[]) {
  const value = getFirstEnvValue(names);

  if (!value) {
    throw new Error(`Missing required environment variable: ${names.join(" or ")}`);
  }

  return value;
}

export const env = {
  databaseUrl: normalizeEnvValue(process.env.DATABASE_URL),
  directUrl: normalizeEnvValue(process.env.DIRECT_URL),
  supabaseUrl: normalizeEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: getFirstEnvValue([
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY",
  ]),
  supabaseServiceRoleKey: normalizeEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY),
  tencentCosSecretId: getFirstEnvValue(["TENCENT_COS_SECRET_ID", "SecretId"]),
  tencentCosSecretKey: getFirstEnvValue(["TENCENT_COS_SECRET_KEY", "SecretKey"]),
  tencentCosBucket: normalizeEnvValue(process.env.TENCENT_COS_BUCKET),
  tencentCosRegion: normalizeEnvValue(process.env.TENCENT_COS_REGION),
  openaiApiKey: normalizeEnvValue(process.env.OPENAI_API_KEY),
  openaiBaseUrl: normalizeEnvValue(process.env.OPENAI_BASE_URL),
  openaiModel: normalizeEnvValue(process.env.OPENAI_MODEL) ?? "gpt-5.4",
};

export const getRequiredEnv = {
  supabaseUrl: () => requireAnyEnv(["NEXT_PUBLIC_SUPABASE_URL"]),
  supabaseAnonKey: () =>
    requireAnyEnv([
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY",
    ]),
  supabaseServiceRoleKey: () => requireAnyEnv(["SUPABASE_SERVICE_ROLE_KEY"]),
  tencentCosSecretId: () => requireAnyEnv(["TENCENT_COS_SECRET_ID", "SecretId"]),
  tencentCosSecretKey: () => requireAnyEnv(["TENCENT_COS_SECRET_KEY", "SecretKey"]),
  tencentCosBucket: () => requireAnyEnv(["TENCENT_COS_BUCKET"]),
  tencentCosRegion: () => requireAnyEnv(["TENCENT_COS_REGION"]),
  openaiApiKey: () => requireAnyEnv(["OPENAI_API_KEY"]),
};
