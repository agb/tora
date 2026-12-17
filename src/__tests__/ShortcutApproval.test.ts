import { gnomeApproval } from "../main/ShortcutApproval";

describe("GNOME shortcut approval", () => {
  const key = "CmdOrCtrl+Alt+Shift+C";
  const entry = (keys: string) =>
    `[('${"A".repeat(32)}-Ctrl+Alt+Shift+C', {'shortcuts': <${keys}>, 'description': <'Tora'>})]`;

  it("compares assigned keys separately from the Electron command id", () => {
    expect(gnomeApproval(entry("['<Shift><Control><Alt>c']"))(key)).toBe("approved");
    expect(gnomeApproval(entry("['<Control><Alt>c']"))(key)).toBe("remapped");
    expect(gnomeApproval(entry("['<Control><Alt>c']"))("CmdOrCtrl+Alt+C")).toBe("not-approved");
  });

  it("distinguishes no consent, disabled bindings and unrecognized output", () => {
    expect(gnomeApproval("@a(sa{sv}) []")(key)).toBe("not-approved");
    expect(gnomeApproval(entry("@as []"))(key)).toBe("not-approved");
    expect(gnomeApproval("unexpected")(key)).toBe("unconfirmed");
  });
});
