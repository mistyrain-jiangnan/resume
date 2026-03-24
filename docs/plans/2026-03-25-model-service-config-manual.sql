do $$ begin
  create type "ModelConfigConnectionStatus" as enum (
    'NOT_CONFIGURED',
    'CONNECTED',
    'FAILED'
  );
exception
  when duplicate_object then null;
end $$;

create table if not exists "ModelServiceConfig" (
  "id" text primary key default 'global',
  "provider" text not null default 'OPENAI',
  "baseUrl" text,
  "model" text not null default 'gpt-5.4',
  "apiKeyEncrypted" text,
  "apiKeyLast4" text,
  "connectionStatus" "ModelConfigConnectionStatus" not null default 'NOT_CONFIGURED',
  "lastTestedAt" timestamp(3),
  "lastConnectionError" text,
  "createdAt" timestamp(3) not null default now(),
  "updatedAt" timestamp(3) not null default now()
);
