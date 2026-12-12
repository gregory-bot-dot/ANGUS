
import type { PermissionLevel } from "../../contracts/src/index.js";
import {
  validateSkillManifest,
  type SkillManifest,
} from "./manifest.js";

export class SkillRegistry {
  private readonly skills = new Map<string, SkillManifest>();

  private clone(manifest: SkillManifest): SkillManifest {
    return {
      ...manifest,
      tools: [...manifest.tools],
      permissions: [...manifest.permissions],
      tags: [...manifest.tags],
      aliases: manifest.aliases
        ? [...manifest.aliases]
        : undefined,
    };
  }

  register(value: unknown): void {
    const validation = validateSkillManifest(value);

    if (!validation.valid) {
      throw new Error(validation.errors.join(" "));
    }

    const manifest = value as SkillManifest;

    if (this.skills.has(manifest.id)) {
      throw new Error(
        `La compétence "${manifest.id}" existe déjà.`
      );
    }

    this.skills.set(manifest.id, this.clone(manifest));
  }

  get(id: string): SkillManifest | undefined {
    const manifest = this.skills.get(id);
    return manifest ? this.clone(manifest) : undefined;
  }

  list(): SkillManifest[] {
    return Array.from(this.skills.values()).map(
      (manifest) => this.clone(manifest)
    );
  }

  has(id: string): boolean {
    return this.skills.has(id);
  }

  findByTags(tags: string[]): SkillManifest[] {
    if (tags.length === 0) {
      return [];
    }

    return this.list().filter((manifest) =>
      tags.every((tag) => manifest.tags.includes(tag))
    );
  }

  availableForPermissions(
    granted: readonly PermissionLevel[]
  ): SkillManifest[] {
    return this.list().filter((manifest) =>
      manifest.permissions.every((permission) =>
        granted.includes(permission)
      )
    );
  }

    selectForMessage(
    message: string,
    granted: readonly PermissionLevel[]
  ): SkillManifest[] {
    const normalize = (value: string): string[] =>
      value
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .match(/[\p{L}\p{N}]+/gu) ?? [];

    const messageTokens = normalize(message);

    if (messageTokens.length === 0) {
      return [];
    }

    const containsPhrase = (keyword: string): boolean => {
      const keywordTokens = normalize(keyword);

      if (keywordTokens.length === 0) {
        return false;
      }

      return messageTokens.some((_, index) =>
        keywordTokens.every(
          (token, offset) =>
            messageTokens[index + offset] === token
        )
      );
    };

    return this.availableForPermissions(granted).filter(
      (skill) =>
        [...skill.tags, ...(skill.aliases ?? [])].some(
          containsPhrase
        )
    );
  }

  unregister(id: string): boolean {
    return this.skills.delete(id);
  }

  clear(): void {
    this.skills.clear();
  }

  get size(): number {
    return this.skills.size;
  }
}
