
import { describe, expect, it } from "vitest";
import { SkillRegistry } from "./registry.js";
import type { SkillManifest } from "./manifest.js";

const createSkill = (
  overrides: Partial<SkillManifest> = {}
): SkillManifest => ({
  id: "calendar-helper",
  name: "Assistant calendrier",
  description: "Aide à organiser le calendrier.",
  version: "1.0.0",
  instructions: "Analyse les événements et prépare des propositions.",
  tools: ["calendar.read"],
  permissions: ["read"],
  tags: ["calendar", "planning"],
  ...overrides,
});

describe("ANGUS SKILLS — SkillRegistry", () => {
  it("enregistre une compétence valide", () => {
    const registry = new SkillRegistry();

    registry.register(createSkill());

    expect(registry.size).toBe(1);
    expect(registry.has("calendar-helper")).toBe(true);
  });

  it("retrouve une compétence par son identifiant", () => {
    const registry = new SkillRegistry();
    registry.register(createSkill());

    expect(registry.get("calendar-helper")?.name).toBe(
      "Assistant calendrier"
    );
  });

  it("refuse les identifiants en doublon", () => {
    const registry = new SkillRegistry();
    registry.register(createSkill());

    expect(() => registry.register(createSkill())).toThrow(
      "existe déjà"
    );
  });

  it("refuse un manifeste invalide", () => {
    const registry = new SkillRegistry();

    expect(() =>
      registry.register({ id: "invalid" })
    ).toThrow();

    expect(registry.size).toBe(0);
  });
  
  it("refuse une compétence sans aucune permission", () => {
    const registry = new SkillRegistry();

    expect(() =>
      registry.register(
        createSkill({
          permissions: [],
        })
      )
    ).toThrow("Permissions invalides.");

    expect(registry.size).toBe(0);
  });
  it("refuse les identifiants d'outils mal formés", () => {
    const registry = new SkillRegistry();

    expect(() =>
      registry.register(
        createSkill({
          tools: ["Calendar Read"],
        })
      )
    ).toThrow("Liste des outils invalide.");

    expect(registry.size).toBe(0);
  });

  it("refuse les outils déclarés en double", () => {
    const registry = new SkillRegistry();

    expect(() =>
      registry.register(
        createSkill({
          tools: ["calendar.read", "calendar.read"],
        })
      )
    ).toThrow("Liste des outils invalide.");

    expect(registry.size).toBe(0);
  });
  it("liste les compétences enregistrées", () => {
    const registry = new SkillRegistry();

    registry.register(createSkill());
    registry.register(
      createSkill({
        id: "task-helper",
        name: "Assistant tâches",
        tags: ["tasks"],
      })
    );

    expect(registry.list()).toHaveLength(2);
  });

  it("recherche les compétences possédant toutes les catégories demandées", () => {
    const registry = new SkillRegistry();
    registry.register(createSkill());

    expect(
      registry.findByTags(["calendar", "planning"])
    ).toHaveLength(1);

    expect(
      registry.findByTags(["calendar", "finance"])
    ).toHaveLength(0);
  });

  it("ne retourne aucune compétence si aucune catégorie n'est demandée", () => {
    const registry = new SkillRegistry();
    registry.register(createSkill());

    expect(registry.findByTags([])).toHaveLength(0);
  });

  it("filtre selon les permissions explicitement accordées", () => {
    const registry = new SkillRegistry();

    registry.register(createSkill());

    registry.register(
      createSkill({
        id: "editor-helper",
        permissions: ["read", "modify"],
      })
    );

    expect(
      registry.availableForPermissions(["read"])
    ).toHaveLength(1);

    expect(
      registry.availableForPermissions(["read", "modify"])
    ).toHaveLength(2);
  });

  it("ne donne pas automatiquement les permissions supérieures", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        permissions: ["modify"],
      })
    );

    expect(
      registry.availableForPermissions(["read"])
    ).toHaveLength(0);
  });

  it("exige toutes les permissions d'une compétence avant de la rendre disponible", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        permissions: ["read", "modify", "sensitive"],
      })
    );

    expect(
      registry.availableForPermissions(["read", "modify"])
    ).toHaveLength(0);

    expect(
      registry.availableForPermissions([
        "read",
        "modify",
        "sensitive",
      ])
    ).toHaveLength(1);
  });

  it("protège les données enregistrées contre les modifications externes", () => {
    const registry = new SkillRegistry();
    const skill = createSkill();

    registry.register(skill);

    skill.tools.push("dangerous.tool");

    expect(
      registry.get("calendar-helper")?.tools
    ).toEqual(["calendar.read"]);
  });

  it("empêche la modification des permissions après enregistrement", () => {
    const registry = new SkillRegistry();
    const skill = createSkill({
      permissions: ["read"],
    });

    registry.register(skill);

    skill.permissions.push("sensitive");

    expect(
      registry.get("calendar-helper")?.permissions
    ).toEqual(["read"]);

    expect(
      registry.availableForPermissions(["read"])
    ).toHaveLength(1);
  });

  it("protège aussi les données retournées par get et list", () => {
    const registry = new SkillRegistry();
    registry.register(createSkill());

    const found = registry.get("calendar-helper")!;
    found.tags.push("modified");

    const listed = registry.list();
    listed[0].permissions.push("sensitive");

    expect(registry.get("calendar-helper")?.tags).toEqual([
      "calendar",
      "planning",
    ]);

    expect(
      registry.get("calendar-helper")?.permissions
    ).toEqual(["read"]);
  });
  it("sélectionne une compétence selon le contenu du message", () => {
    const registry = new SkillRegistry();
    registry.register(createSkill());

    const selected = registry.selectForMessage(
      "Aide-moi à faire du planning",
      ["read"]
    );

    expect(selected).toHaveLength(1);
    expect(selected[0].id).toBe("calendar-helper");
  });

  it("ignore les différences de majuscules et d'accents", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        tags: ["redaction"],
      })
    );

    expect(
      registry.selectForMessage("RÉDACTION", ["read"])
    ).toHaveLength(1);
  });

  it("sélectionne une compétence grâce à un synonyme", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        tags: ["calendar"],
        aliases: ["rendez-vous", "agenda", "événements"],
      })
    );

    const selected = registry.selectForMessage(
      "Aide-moi à organiser mon agenda",
      ["read"]
    );

    expect(selected).toHaveLength(1);
    expect(selected[0].id).toBe("calendar-helper");
  });

  it("reconnaît les synonymes sans tenir compte des accents", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        aliases: ["événements"],
      })
    );

    expect(
      registry.selectForMessage("EVENEMENTS", ["read"])
    ).toHaveLength(1);
  });

  it("protège les synonymes contre les modifications externes", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        aliases: ["agenda"],
      })
    );

    const skill = registry.get("calendar-helper")!;
    skill.aliases!.push("danger");

    expect(
      registry.get("calendar-helper")?.aliases
    ).toEqual(["agenda"]);
  });

  it("ne sélectionne jamais une compétence sans permission suffisante", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        permissions: ["read", "modify"],
      })
    );

    expect(
      registry.selectForMessage("planning", ["read"])
    ).toHaveLength(0);
  });
    it("sélectionne plusieurs compétences pour une demande combinée", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        id: "research-helper",
        name: "Recherche",
        tags: ["recherche"],
        permissions: ["read"],
      })
    );

    registry.register(
      createSkill({
        id: "writing-helper",
        name: "Rédaction",
        tags: ["redaction"],
        aliases: ["redige"],
        permissions: ["prepare"],
      })
    );

    const selected = registry.selectForMessage(
      "Recherche des informations puis redige un document",
      ["read", "prepare"]
    );

    expect(selected.map((skill) => skill.id)).toEqual([
      "research-helper",
      "writing-helper",
    ]);
  });

  it("exclut une compétence si ses permissions ne sont pas accordées", () => {
    const registry = new SkillRegistry();

    registry.register(
      createSkill({
        id: "research-helper",
        tags: ["recherche"],
        permissions: ["read"],
      })
    );

    registry.register(
      createSkill({
        id: "writing-helper",
        tags: ["redaction"],
        aliases: ["redige"],
        permissions: ["prepare"],
      })
    );

    const selected = registry.selectForMessage(
      "Recherche puis redige un document",
      ["read"]
    );

    expect(selected.map((skill) => skill.id)).toEqual([
      "research-helper",
    ]);
  });
  it("supprime une compétence", () => {
    const registry = new SkillRegistry();
    registry.register(createSkill());

    expect(registry.unregister("calendar-helper")).toBe(true);
    expect(registry.has("calendar-helper")).toBe(false);
    expect(registry.size).toBe(0);
  });

  it("retourne false si la compétence à supprimer n'existe pas", () => {
    const registry = new SkillRegistry();

    expect(registry.unregister("unknown")).toBe(false);
  });

  it("vide complètement le registre", () => {
    const registry = new SkillRegistry();

    registry.register(createSkill());
    registry.register(
      createSkill({ id: "task-helper" })
    );

    registry.clear();

    expect(registry.size).toBe(0);
    expect(registry.list()).toEqual([]);
  });
});
