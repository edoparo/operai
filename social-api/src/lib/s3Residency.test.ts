/**
 * The EU-residency guard of the thumbnails bucket (specs/20261222-postforge T10; AGENTS.md "Data residency"; ADR
 * 20260716-eu-object-storage-refund-attachments): the same endpoint-aware rule as the other bucket-owning services, and the start refusal
 * `env.ts` builds on it. A refusal names a variable and the rule, never a received value.
 */
import { describe, expect, it } from "bun:test";
import { parseEnv } from "./env";
import { checkEuResidency, isAwsS3Endpoint, needsPathStyleAddressing, EU_AWS_REGIONS } from "./s3Residency";

describe("checkEuResidency", () => {
  it("accepts a real AWS endpoint in an EU region, and refuses one outside the EU list", () => {
    for (const region of EU_AWS_REGIONS) expect(checkEuResidency("https://s3.eu-west-1.amazonaws.com", region, [])).toBeNull();
    expect(checkEuResidency("https://s3.us-east-1.amazonaws.com", "us-east-1", [])).toContain("SOCIAL_S3_REGION");
    expect(checkEuResidency("https://s3.amazonaws.com", "ap-southeast-1", ["storageapi.dev"])).toContain("SOCIAL_S3_REGION");
  });

  it("judges any other host only by the operator's EU host list: the region string means nothing there", () => {
    expect(checkEuResidency("https://t3.storageapi.dev", "us-east-1", ["storageapi.dev"])).toBeNull();
    expect(checkEuResidency("https://storageapi.dev", "auto", ["storageapi.dev"])).toBeNull();
    expect(checkEuResidency("https://t3.storageapi.dev", "eu-west-1", [])).toContain("SOCIAL_S3_EU_ENDPOINT_HOSTS");
    expect(checkEuResidency("https://bucket.example.com", "eu-west-1", ["storageapi.dev"])).toContain("SOCIAL_S3_EU_ENDPOINT_HOSTS");
  });

  it("matches a host at a label boundary: a look-alike suffix is not on the list", () => {
    expect(checkEuResidency("https://evilstorageapi.dev", "x", ["storageapi.dev"])).not.toBeNull();
    expect(checkEuResidency("https://storageapi.dev.evil.test", "x", ["storageapi.dev"])).not.toBeNull();
  });

  it("never echoes the endpoint it was given, so a URL with credentials in it stays out of a log", () => {
    for (const endpoint of ["https://key:sentinel-secret@bucket.example.com/path", "not a url sentinel-secret"]) {
      for (const hosts of [[], ["storageapi.dev"]]) expect(checkEuResidency(endpoint, "eu-west-1", hosts) ?? "").not.toContain("sentinel-secret");
    }
  });

  it("recognises an AWS endpoint by its host only, and asks path-style addressing of every other one", () => {
    expect(isAwsS3Endpoint("https://s3.eu-west-1.amazonaws.com")).toBe(true);
    expect(isAwsS3Endpoint("https://amazonaws.com.evil.test")).toBe(false);
    expect(needsPathStyleAddressing("http://localhost:9000")).toBe(true);
    expect(needsPathStyleAddressing("https://s3.eu-west-1.amazonaws.com")).toBe(false);
  });
});

describe("the start refusal (env.ts)", () => {
  const BASE = {
    DATABASE_URL: "postgresql://u:p@localhost:5435/social",
    ALLOWED_ORIGINS: "http://localhost:5173",
    AUTH_JWKS_URL: "http://localhost:3001/auth/jwks",
    AUTH_ISSUER: "http://localhost:3001",
    AUTH_AUDIENCE: "operai-suite",
    AUTH_BASE_URL: "http://localhost:3001",
    SOCIAL_TOKEN_KEYS: `1:${Buffer.alloc(32, 3).toString("base64")}`,
    SOCIAL_S3_BUCKET: "social",
    SOCIAL_S3_ACCESS_KEY_ID: "id",
    SOCIAL_S3_SECRET_ACCESS_KEY: "sentinel-s3-secret",
  } as const;
  const errorsOf = (extra: Record<string, string>) => {
    const result = parseEnv({ ...BASE, ...extra });
    return result.ok ? null : result.errors;
  };

  it("stops the start for a non-AWS endpoint with no EU host list, naming the variable", () => {
    const errors = errorsOf({ SOCIAL_S3_ENDPOINT: "https://t3.storageapi.dev", SOCIAL_S3_REGION: "auto" });
    expect(Object.keys(errors ?? {})).toEqual(["SOCIAL_S3_EU_ENDPOINT_HOSTS"]);
  });

  it("stops the start for a non-EU AWS region, and for a host that is not on the list", () => {
    expect(Object.keys(errorsOf({ SOCIAL_S3_ENDPOINT: "https://s3.us-east-1.amazonaws.com", SOCIAL_S3_REGION: "us-east-1" }) ?? {})).toEqual(["SOCIAL_S3_REGION"]);
    expect(Object.keys(errorsOf({ SOCIAL_S3_ENDPOINT: "https://bucket.example.com", SOCIAL_S3_REGION: "auto", SOCIAL_S3_EU_ENDPOINT_HOSTS: "storageapi.dev" }) ?? {})).toEqual(["SOCIAL_S3_EU_ENDPOINT_HOSTS"]);
  });

  it("starts for an EU endpoint, and for a local one on the declared list", () => {
    expect(errorsOf({ SOCIAL_S3_ENDPOINT: "https://s3.eu-central-1.amazonaws.com", SOCIAL_S3_REGION: "eu-central-1" })).toBeNull();
    expect(errorsOf({ SOCIAL_S3_ENDPOINT: "https://t3.storageapi.dev", SOCIAL_S3_REGION: "auto", SOCIAL_S3_EU_ENDPOINT_HOSTS: "Storageapi.dev, other.eu" })).toBeNull();
    expect(errorsOf({ SOCIAL_S3_ENDPOINT: "http://localhost:9000", SOCIAL_S3_REGION: "us-east-1", SOCIAL_S3_EU_ENDPOINT_HOSTS: "localhost" })).toBeNull();
  });

  it("never echoes the endpoint or a credential in the refusal", () => {
    const errors = errorsOf({ SOCIAL_S3_ENDPOINT: "https://key:sentinel-endpoint-userinfo@bucket.example.com", SOCIAL_S3_REGION: "auto" });
    const text = JSON.stringify(errors);
    expect(errors).not.toBeNull();
    for (const secret of ["sentinel-endpoint-userinfo", "sentinel-s3-secret"]) expect(text).not.toContain(secret);
  });
});
