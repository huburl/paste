// Accès Firestore pour les pastes.
//
// pastes/{id}              document PUBLIC : titre, contenu (en clair si non protégé), langage
//                          indicatif, compteur de vues. Rien de personnel.
// pastes/{id}/secrets/{h}  contenu d'un paste protégé par mot de passe ; l'identifiant est le
//                          SHA-256 de l'id + mot de passe — introuvable sans le mot de passe,
//                          et jamais révélé dans le document public (voir firestore.rules).
import {
  collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, where,
  serverTimestamp, Timestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";
import { randomId, pasteSecretIdFor } from "./utils.js";

const pasteRef = (id) => doc(db, "pastes", id);
const secretRef = (id, hash) => doc(db, "pastes", id, "secrets", hash);

/** Crée un paste. Renvoie l'identifiant généré. */
export async function createPaste({ title = "", content, language = "", password = "", burnAfterRead = false, expiryMs = null, uid = null }) {
  const id = randomId(22);
  const now = Date.now();
  const expiresAt = expiryMs ? Timestamp.fromDate(new Date(now + expiryMs)) : null;
  // Filet de sécurité : purge automatique au plus tard un an après création (politique TTL, voir README).
  const purgeAt = Timestamp.fromDate(new Date(now + (expiryMs || 365 * 24 * 60 * 60 * 1000) + 24 * 60 * 60 * 1000));
  const protectedByPassword = Boolean(password);

  await setDoc(pasteRef(id), {
    ownerId: uid,
    title: String(title || "").slice(0, 120),
    content: protectedByPassword ? null : String(content).slice(0, 400000),
    protected: protectedByPassword,
    language: String(language || "").slice(0, 30),
    burnAfterRead: Boolean(burnAfterRead),
    active: true,
    views: 0,
    expiresAt,
    purgeAt,
    burnedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (protectedByPassword) {
    const hash = await pasteSecretIdFor(id, password);
    await setDoc(secretRef(id, hash), { content: String(content).slice(0, 400000) });
  }

  return { id };
}

/** Charge le document public d'un paste (content == null s'il est protégé par mot de passe). */
export async function fetchPaste(id) {
  const snap = await getDoc(pasteRef(id));
  if (!snap.exists()) throw Object.assign(new Error("gone"), { code: "gone" });
  return snap.data();
}

/** Tente de déverrouiller un paste protégé ; lève une erreur si le mot de passe est incorrect. */
export async function unlockPaste(id, password) {
  const hash = await pasteSecretIdFor(id, password);
  const snap = await getDoc(secretRef(id, hash));
  if (!snap.exists()) throw Object.assign(new Error("wrong-password"), { code: "wrong-password" });
  return snap.data().content;
}

/** Enregistre une vue ; si le paste est à lecture unique, le marque détruit dans la foulée. */
export async function recordView(id, burnAfterRead) {
  // La règle Firestore vérifie que la nouvelle valeur vaut exactement l'ancienne + 1 : on relit
  // donc la valeur courante juste avant d'écrire.
  const snap = await getDoc(pasteRef(id));
  const views = (snap.data().views || 0) + 1;
  await updateDoc(pasteRef(id), burnAfterRead
    ? { views, burnedAt: serverTimestamp() }
    : { views });
}

export function pasteStatus(p) {
  if (p.burnedAt) return { key: "read", label: "Lu puis détruit" };
  if (!p.active) return { key: "paused", label: "En pause" };
  const exp = p.expiresAt?.toDate ? p.expiresAt.toDate() : p.expiresAt;
  if (exp && exp.getTime() <= Date.now()) return { key: "expired", label: "Expiré" };
  return { key: "live", label: "En ligne" };
}

/** Écoute en temps réel les pastes d'un compte. */
export function watchMyPastes(uid, callback, onError) {
  return onSnapshot(query(collection(db, "pastes"), where("ownerId", "==", uid)), (snap) => {
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    callback(list);
  }, onError);
}

export function togglePasteActive(id, active) {
  return updateDoc(pasteRef(id), { active, updatedAt: serverTimestamp() });
}

/** Modifie un paste NON protégé par mot de passe (titre, contenu, langage). */
export function updatePaste(id, { title, content, language }) {
  return updateDoc(pasteRef(id), {
    title: String(title || "").slice(0, 120),
    content: String(content).slice(0, 400000),
    language: String(language || "").slice(0, 30),
    updatedAt: serverTimestamp(),
  });
}

export function deletePaste(id) {
  return deleteDoc(pasteRef(id));
}
