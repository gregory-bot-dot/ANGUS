
import type { PermissionLevel } from "../../contracts/src/index.js";
import {
  validateToolManifest,
  type ToolManifest,
} from "./manifest.js";

export class ToolRegistry {
  private readonly tools = new Map<string, ToolManifest>();

  private clone(manifest: ToolManifest): ToolManifest {
    return {
      ...manifest,
      requiredPermissions: [
        ...manifest.requiredPermissions,
      ],
      inputSchema: Object.fromEntries(
        Object.entries(manifest.inputSchema).map(
          ([key, field]) => [key, { ...field }]
        )
      ),
    };
  }

  register(value: unknown): void {
    const validation = validateToolManifest(value);

    if (!validation.valid) {
      throw new Error(validation.errors.join(" "));
    }

    const manifest = value as ToolManifest;

    if (this.tools.has(manifest.id)) {
      throw new Error(
        `L'outil "${manifest.id}" existe déjà.`
      );
    }

    this.tools.set(manifest.id, this.clone(manifest));
  }

  get(id: string): ToolManifest | undefined {
    const manifest = this.tools.get(id);
    return manifest ? this.clone(manifest) : undefined;
  }

  has(id: string): boolean {
    return this.tools.has(id);
  }

  list(): ToolManifest[] {
    return Array.from(this.tools.values()).map(
      (manifest) => this.clone(manifest)
    );
  }

  availableForPermissions(
    granted: readonly PermissionLevel[]
  ): ToolManifest[] {
    return this.list().filter((tool) =>
      tool.requiredPermissions.every((permission) =>
        granted.includes(permission)
      )
    );
  }

  isAuthorized(
    id: string,
    granted: readonly PermissionLevel[]
  ): boolean {
    const tool = this.tools.get(id);

    if (!tool) {
      return false;
    }

    return tool.requiredPermissions.every(
      (permission) => granted.includes(permission)
    );
  }

  unregister(id: string): boolean {
    return this.tools.delete(id);
  }

  clear(): void {
    this.tools.clear();
  }

  get size(): number {
    return this.tools.size;
  }
}
