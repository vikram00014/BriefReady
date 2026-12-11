import type { ProjectRevision } from "@/lib/schemas/briefready";

const STORE = "projects";
export interface SavedProjectEntry {
  projectId: string;
  title: string;
  updatedAt: string;
  revision: ProjectRevision;
}

const sessionDrafts = new Map<string, SavedProjectEntry>();

async function inStore<T>(
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = window.indexedDB.open("briefready_local_v1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "projectId" });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error("Draft storage is blocked"));
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const operation = request(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(operation.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Draft transaction failed"));
    });
  } finally {
    db.close();
  }
}

export async function saveProjectLocally(revision: ProjectRevision): Promise<"device" | "tab"> {
  const entry = { projectId: revision.projectId, title: revision.projectTitle, updatedAt: new Date().toISOString(), revision };
  try {
    await inStore("readwrite", store => store.put(entry));
    sessionDrafts.delete(entry.projectId);
    return "device";
  } catch {
    sessionDrafts.set(entry.projectId, entry);
    return "tab";
  }
}

export async function listSavedProjects(): Promise<SavedProjectEntry[]> {
  const stored: SavedProjectEntry[] = await inStore("readonly", store => store.getAll()).catch(() => []);
  const entries = new Map(stored.map(entry => [entry.projectId, entry]));
  for (const [id, draft] of sessionDrafts) entries.set(id, draft);
  return [...entries.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteSavedProject(projectId: string) {
  const removed = sessionDrafts.delete(projectId);
  return inStore("readwrite", store => store.delete(projectId)).then(() => true, () => removed);
}

export async function clearAllSavedProjects() {
  sessionDrafts.clear();
  return inStore("readwrite", store => store.clear()).then(() => true, () => false);
}
