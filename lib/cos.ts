import COS from "cos-nodejs-sdk-v5";
import { getRequiredEnv } from "@/lib/env";

let client: COS | null = null;

type BucketOverride = {
  bucket?: string | null;
  region?: string | null;
};

export type CosObjectLocation = {
  key: string;
  bucket?: string | null;
  region?: string | null;
};

function getCosClient() {
  if (!client) {
    client = new COS({
      SecretId: getRequiredEnv.tencentCosSecretId(),
      SecretKey: getRequiredEnv.tencentCosSecretKey(),
    });
  }

  return client;
}

export function getDefaultCosBucketConfig() {
  return {
    bucket: getRequiredEnv.tencentCosBucket(),
    region: getRequiredEnv.tencentCosRegion(),
  };
}

function getBucketConfig(override?: BucketOverride) {
  return {
    Bucket: override?.bucket || getRequiredEnv.tencentCosBucket(),
    Region: override?.region || getRequiredEnv.tencentCosRegion(),
  };
}

export async function uploadCosObject(input: {
  key: string;
  body: Buffer;
  contentType: string;
  contentLength: number;
  bucket?: string | null;
  region?: string | null;
}) {
  return getCosClient().putObject({
    ...getBucketConfig(input),
    Key: input.key,
    Body: input.body,
    ContentType: input.contentType,
    ContentLength: input.contentLength,
  });
}

export async function downloadCosObject(input: CosObjectLocation) {
  const result = await getCosClient().getObject({
    ...getBucketConfig(input),
    Key: input.key,
  });

  return result.Body;
}

export async function deleteCosObjects(objects: CosObjectLocation[]) {
  if (objects.length === 0) {
    return;
  }

  const groups = new Map<string, CosObjectLocation[]>();

  for (const object of objects) {
    const bucket = object.bucket || getRequiredEnv.tencentCosBucket();
    const region = object.region || getRequiredEnv.tencentCosRegion();
    const groupKey = `${bucket}@@${region}`;
    const current = groups.get(groupKey) ?? [];

    current.push({
      ...object,
      bucket,
      region,
    });
    groups.set(groupKey, current);
  }

  for (const group of groups.values()) {
    if (group.length === 1) {
      const [object] = group;

      await getCosClient().deleteObject({
        ...getBucketConfig(object),
        Key: object.key,
      });
      continue;
    }

    await getCosClient().deleteMultipleObject({
      ...getBucketConfig(group[0]),
      Objects: group.map((object) => ({ Key: object.key })),
      Quiet: true,
    });
  }
}
