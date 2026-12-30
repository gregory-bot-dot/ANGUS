import { describe, expect, it } from "vitest";
import { parseWorkMode, usableResearchSources, workModeMessage } from "./work-mode.js";

describe("work modes", () => {
  it("keeps the existing default and rejects unknown modes", () => {
    expect(parseWorkMode(undefined)).toBe("assistant");
    expect(workModeMessage("assistant", "Original")).toBe("Original");
    expect(parseWorkMode("flash")).toBe("flash");
    expect(parseWorkMode("research")).toBe("research");
    expect(parseWorkMode("mission")).toBeNull();
    expect(parseWorkMode(null)).toBeNull();
  });
  it("keeps only safe, unique links from search results", () => {
    const source = {title:"Report",url:"https://example.org/report",content:"Evidence",score:null,publishedDate:null};
    expect(usableResearchSources([source,source,{...source,url:"javascript:bad"},{...source,url:"https://user:pass@example.org/"},{...source,content:" "}])).toEqual([source]);
  });
});
