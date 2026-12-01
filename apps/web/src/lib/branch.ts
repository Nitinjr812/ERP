// The branch the Super Admin is working in. Sent with every request as X-Branch-Id (branch staff are fixed to their own
// branch by the server, whatever is sent).
const KEY = "erp.branch";
let current = "";
export const branchHeader = () => current;
export const storedBranch = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
export const setBranchId = (id: string) => { current = id; try { localStorage.setItem(KEY, id); } catch { /* private mode */ } };
export const clearBranchId = () => { current = ""; };
