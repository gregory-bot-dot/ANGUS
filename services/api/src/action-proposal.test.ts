
import { describe, expect, it } from "vitest";
import { parseActionProposal } from "./action-proposal.js";

describe("ANGUS — Analyse des propositions d'action", () => {
  it("ignore une réponse normale de l'IA", () => {
    expect(
      parseActionProposal("Voici une réponse classique.")
    ).toBeNull();
  });

  it("reconnaît une proposition valide", () => {
    const result = parseActionProposal(
      `ANGUS_ACTION_PROPOSAL
{
  "type": "action_proposal",
  "toolId": "mission.pause",
  "payload": {
    "missionId": "mission-001"
  },
  "explanation": "Mettre la mission en pause."
}`
    );

    expect(result).toEqual({
      type: "action_proposal",
      toolId: "mission.pause",
      payload: {
        missionId: "mission-001",
      },
      explanation: "Mettre la mission en pause.",
    });
  });

  it("refuse un JSON invalide", () => {
    expect(() =>
      parseActionProposal(
        "ANGUS_ACTION_PROPOSAL {invalid}"
      )
    ).toThrow("Format JSON");
  });

  it("refuse un identifiant d'outil invalide", () => {
    expect(() =>
      parseActionProposal(
        `ANGUS_ACTION_PROPOSAL
{
  "type": "action_proposal",
  "toolId": "../mission.pause",
  "payload": {}
}`
      )
    ).toThrow("Identifiant d'outil invalide");
  });

  it("refuse les champs supplémentaires", () => {
    expect(() =>
      parseActionProposal(
        `ANGUS_ACTION_PROPOSAL
{
  "type": "action_proposal",
  "toolId": "mission.pause",
  "payload": {},
  "executeImmediately": true
}`
      )
    ).toThrow("champs inconnus");
  });

  it("refuse les données non JSON", () => {
    expect(() =>
      parseActionProposal(
        `ANGUS_ACTION_PROPOSAL
{
  "type": "action_proposal",
  "toolId": "mission.pause",
  "payload": {
    "value": null
  }
}`
      )
    ).not.toThrow();
  });

  it("refuse les propriétés dangereuses", () => {
    expect(() =>
      parseActionProposal(
        `ANGUS_ACTION_PROPOSAL
{
  "type": "action_proposal",
  "toolId": "mission.pause",
  "payload": {
    "__proto__": {
      "admin": true
    }
  }
}`
      )
    ).toThrow("Contenu de proposition invalide");
  });

  it("refuse une explication trop longue", () => {
    expect(() =>
      parseActionProposal(
        "ANGUS_ACTION_PROPOSAL " +
        JSON.stringify({
          type: "action_proposal",
          toolId: "mission.pause",
          payload: {},
          explanation: "x".repeat(2001),
        })
      )
    ).toThrow("Explication de proposition invalide");
  });
});
