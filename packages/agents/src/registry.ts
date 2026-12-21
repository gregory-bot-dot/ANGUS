import type { PermissionLevel } from "../../contracts/src/index.js";
import {
  validateAgentManifest,
  type AgentManifest,
  type AgentRole,
} from "./manifest.js";

export class AgentRegistry {
  private readonly agents = new Map<string, AgentManifest>();

  private clone(manifest: AgentManifest): AgentManifest {
    return {
      ...manifest,
      skills: [...manifest.skills],
      tools: [...manifest.tools],
      permissions: [...manifest.permissions],
      tags: [...manifest.tags],
    };
  }

  register(value: unknown): void {
    const validation = validateAgentManifest(value);

    if (!validation.valid) {
      throw new Error(validation.errors.join(" "));
    }

    const manifest = value as AgentManifest;

    if (this.agents.has(manifest.id)) {
      throw new Error(
        `L'agent "${manifest.id}" existe déjà.`
      );
    }

    this.agents.set(manifest.id, this.clone(manifest));
  }

  get(id: string): AgentManifest | undefined {
    const manifest = this.agents.get(id);
    return manifest ? this.clone(manifest) : undefined;
  }

  list(): AgentManifest[] {
    return Array.from(this.agents.values()).map(
      (manifest) => this.clone(manifest)
    );
  }

  has(id: string): boolean {
    return this.agents.has(id);
  }

  findByRole(role: AgentRole): AgentManifest[] {
    return this.list().filter(
      (manifest) => manifest.role === role
    );
  }

  findByTags(tags: string[]): AgentManifest[] {
    if (tags.length === 0) {
      return [];
    }

    return this.list().filter((manifest) =>
      tags.every((tag) => manifest.tags.includes(tag))
    );
  }

  availableForPermissions(
    granted: readonly PermissionLevel[]
  ): AgentManifest[] {
    return this.list().filter((manifest) =>
      manifest.permissions.every((permission) =>
        granted.includes(permission)
      )
    );
  }

  unregister(id: string): boolean {
    return this.agents.delete(id);
  }

  clear(): void {
    this.agents.clear();
  }

  get size(): number {
    return this.agents.size;
  }
}