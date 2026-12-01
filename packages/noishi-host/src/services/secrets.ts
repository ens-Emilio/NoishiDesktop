/**
 * Native OS credential vault backed by Electron `safeStorage` when available.
 * Headless hosts (sidecar) skip encryption and report vault unavailable.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const requireElectron = createRequire(import.meta.url);

type SafeStorage = {
	isEncryptionAvailable(): boolean;
	encryptString(value: string): Buffer;
	decryptString(buffer: Buffer): string;
};

function safeStorage(): SafeStorage | null {
	try {
		const electron = requireElectron("electron") as { safeStorage: SafeStorage };
		return electron.safeStorage;
	} catch {
		return null;
	}
}

function secretsDir(): string {
	return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "noishi");
}

function secretsPath(): string {
	return join(secretsDir(), "secrets.enc.json");
}

type SecretStore = Record<string, string>;

function readStore(): SecretStore {
	const path = secretsPath();
	if (!existsSync(path)) return {};
	try {
		return JSON.parse(readFileSync(path, "utf-8")) as SecretStore;
	} catch {
		return {};
	}
}

function writeStore(store: SecretStore): void {
	mkdirSync(secretsDir(), { recursive: true });
	writeFileSync(secretsPath(), JSON.stringify(store, null, 2), { mode: 0o600 });
}

export function isVaultAvailable(): boolean {
	try {
		return safeStorage()?.isEncryptionAvailable() ?? false;
	} catch {
		return false;
	}
}

export function setSecret(key: string, value: string): boolean {
	const vault = safeStorage();
	if (!vault?.isEncryptionAvailable()) return false;
	const store = readStore();
	store[key] = vault.encryptString(value).toString("base64");
	writeStore(store);
	return true;
}

export function getSecret(key: string): string | null {
	const vault = safeStorage();
	if (!vault?.isEncryptionAvailable()) return null;
	const store = readStore();
	const encoded = store[key];
	if (!encoded) return null;
	try {
		return vault.decryptString(Buffer.from(encoded, "base64"));
	} catch {
		return null;
	}
}

export function deleteSecret(key: string): boolean {
	const store = readStore();
	if (!(key in store)) return false;
	delete store[key];
	writeStore(store);
	return true;
}

export function listSecretKeys(): string[] {
	return Object.keys(readStore());
}