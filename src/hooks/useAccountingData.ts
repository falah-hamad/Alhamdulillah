import {recordEdition} from "../lib/invoiceEditions";
import {prepareInvoiceDeletion,deletionProductIds,deletionVersion,type InvoiceDeletionRequest,type InvoiceDeletionProof} from "../lib/invoiceDeletion";
import {cancellationProductIds} from "../lib/movementCancellation";
import {accountingIdentity} from "../lib/accountingIdentity";
import {applyInvoiceMovements,type MovementRequest,type MovementBatch} from "../lib/invoiceMovements";
import {accountingVersion,prepareEmbeddedStockSave} from "../lib/embeddedStock";
import {embeddedReturnInvoice,parseEmbeddedReturnKey,writeEmbeddedReturnInvoice,nativeReturnInvoice} from "../lib/embeddedReturnInvoice";
import {getCustomerAccountingSheets} from "../lib/accountingSheets";
import {commitGuestAccountingMutation,recoverGuestAccountingMutation} from "../lib/guestAccountingMutation";
import type {Session,Stamp,PosRecord} from "../lib/pos";
import {commitGuestReturn,recoverGuestReturn} from "../lib/returnLocalCommit";
import { applySalesReturn, settleReturnCredit, hasIncomingInvoiceReference, type SalesReturnRequest, type SalesReturnRecord, type ReturnCreditRequest } from "../lib/salesReturns";
import type { DocumentTemplateSettings } from "../lib/documentTemplates";
import { applyRequestAction, readLocalRequests, REQUEST_STORAGE_KEY, type RequestAction, type PurchaseRequest } from "../lib/purchaseRequests";
import { stockCountPatch } from "../lib/sidebarOperations";
import {withOpenAccountTemplate} from "../studio/invoiceDesign";
import { useState, useEffect, useRef, useMemo } from "react";
import {
  Customer,
  CustomerFolder,
  Product,
  ProductStockMovement,
  Invoice,
  Payment,
  SystemSettings,
  CustomerChangeLogItem,
  AccountingSheet,
  AccountingSheetCategory,
  AccountingSheetRow,
  CloudBackupItem,
  Supplier,
} from "../types";
import { getCustomerLedgerTotals } from "../lib/debtLedgerSources";
import { applyPurchaseAction, type PurchaseAction } from "../lib/purchaseWorkflow";
import type { ProductOperationPatch } from "../lib/operationalModules";
import { recordProductPriceChange } from "../lib/productPriceHistory";
import { formatChangeLogDateTime } from "../utils/changeLogUtils";
import {
  sampleCustomerFolders,
  sampleCustomers,
  sampleProducts,
  sampleInvoices,
  samplePayments,
  defaultSettings,
} from "../sampleData";
import { useAuth } from "../contexts/AuthContext";
import { 
  db, 
  handleFirestoreError, 
  OperationType 
} from "../lib/firebase";
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  runTransaction,
  deleteDoc,
  onSnapshot,
  getDoc,
  getDocs,query,where,
  writeBatch,
} from "firebase/firestore";
import {
  dispatchAccountingNotification,
  dispatchCustomerAddedNotification,
} from "../lib/notifications";
import { formatThousands } from "../utils/numberFormatting";
import { normalizeSystemSettings, pickBusinessSetupFields, prepareBusinessSetupSave, type BusinessSetupFields, type BusinessSetupSaveResult } from "../lib/businessSetup";


// Generate collision-resistant IDs; Date.now() alone can collide during bulk imports.
let recordIdFallbackCounter = 0;
function createUniqueRecordId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return prefix + "-" + crypto.randomUUID();
    }
  } catch {
    // Fall through for older webviews.
  }
  recordIdFallbackCounter += 1;
  return prefix + "-" + Date.now() + "-" + recordIdFallbackCounter + "-" + Math.random().toString(36).slice(2, 12);
}

// Helper to remove undefined properties which Firestore rejects
function cleanForFirestore<T>(data: T): any {
  return JSON.parse(
    JSON.stringify(data, (key, value) => (value === undefined ? null : value))
  );
}

export function useAccountingData() {
  const { currentUser } = useAuth();

  const [folders, setFolders] = useState<CustomerFolder[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [changeLogs, setChangeLogs] = useState<CustomerChangeLogItem[]>([]);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupItem[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(defaultSettings);
  const displaySettings=useMemo(()=>withOpenAccountTemplate(settings),[settings]);
  const [loading, setLoading] = useState(true);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);

  // Keep references to latest states to avoid stale closures in listeners
  const latestState = useRef({
    folders,
    customers,
    products,
    suppliers,
    invoices,
    payments,
    changeLogs,
    settings,
  });

  useEffect(() => {
    latestState.current = {
      folders,
      customers,
      products,
      suppliers,
      invoices,
      payments,
      changeLogs,
      settings,
    };
  });

  // Track active user ID to avoid race conditions on rapid user switching
  const activeUserIdRef = useRef<string | null>(currentUser?.uid || null);

  // Helper to scope storage keys per authenticated user or guest
  const getScopedKey = (entity: string, uid?: string | null) => {
    if (uid) {
      return `acc_u_${uid}_${entity}`;
    }
    return `acc_guest_${entity}`;
  };

  const saveScopedStorage = (entity: string, data: any) => {
    try {
      const key = getScopedKey(entity, currentUser?.uid);
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
      console.warn("Scoped storage error:", e);
    }
  };

  // Load from Firestore when currentUser is available, or fallback to LocalStorage
  useEffect(() => {
    const currentUid = currentUser?.uid || null;
    activeUserIdRef.current = currentUid;

    // 1. Immediately wipe in-memory state on user switch to ensure zero data leakage between accounts
    setFolders([]);
    setCustomers([]);
    setProducts([]);
    setSuppliers([]);
    setInvoices([]);
    setPayments([]);
    setChangeLogs([]);
    setCloudBackups([]);
    setSettings(defaultSettings);
    setLoading(true);

    if (!currentUser) {
      // LocalStorage mode for guest / before login (strictly scoped to guest keys)
      try {
        try { recoverGuestReturn(localStorage);recoverGuestAccountingMutation(localStorage); } catch(err) { console.error("Pending guest return recovery failed:",err); }
        const guestFolders = localStorage.getItem(getScopedKey("folders", null));
        const guestCustomers = localStorage.getItem(getScopedKey("customers", null));
        const guestProducts = localStorage.getItem(getScopedKey("products", null));
        const guestSuppliers = localStorage.getItem(getScopedKey("suppliers", null));
        const guestInvoices = localStorage.getItem(getScopedKey("invoices", null));
        const guestPayments = localStorage.getItem(getScopedKey("payments", null));
        const guestChangeLogs = localStorage.getItem(getScopedKey("change_logs", null));
        const guestSettings = localStorage.getItem(getScopedKey("settings", null));

        if (guestCustomers && guestProducts && guestInvoices) {
          setFolders(guestFolders ? JSON.parse(guestFolders) : []);
          setCustomers(JSON.parse(guestCustomers));
          setProducts(JSON.parse(guestProducts));
          setSuppliers(guestSuppliers ? JSON.parse(guestSuppliers) : []);
          setInvoices(JSON.parse(guestInvoices));
          setPayments(guestPayments ? JSON.parse(guestPayments) : []);
          setChangeLogs(guestChangeLogs ? JSON.parse(guestChangeLogs) : []);

        } else {
          setFolders([]);
          setCustomers([]);
          setProducts([]);
          setSuppliers([]);
          setInvoices([]);
          setPayments([]);
          setChangeLogs([]);
        }
        // The setup can be saved before the first customer, product or invoice.
        if (guestSettings) setSettings(normalizeSystemSettings(JSON.parse(guestSettings)));
      } catch (e) {
        console.error("Error loading guest accounting data:", e);
      } finally {
        setLoading(false);
        setIsCloudSyncing(false);
      }
      return;
    }

    // Authenticated Mode: Real-time Cloud Firestore synchronization scoped to this user
    const userId = currentUser.uid;
    setIsCloudSyncing(true);

    // 2. Pre-hydrate from THIS user's scoped local cache for instantaneous rendering without cross-user leakage
    try {
      const cachedFolders = localStorage.getItem(getScopedKey("folders", userId));
      const cachedCustomers = localStorage.getItem(getScopedKey("customers", userId));
      const cachedProducts = localStorage.getItem(getScopedKey("products", userId));
      const cachedSuppliers = localStorage.getItem(getScopedKey("suppliers", userId));
      const cachedInvoices = localStorage.getItem(getScopedKey("invoices", userId));
      const cachedPayments = localStorage.getItem(getScopedKey("payments", userId));
      const cachedChangeLogs = localStorage.getItem(getScopedKey("change_logs", userId));
      const cachedSettings = localStorage.getItem(getScopedKey("settings", userId));

      if (cachedFolders) setFolders(JSON.parse(cachedFolders));
      if (cachedCustomers) setCustomers(JSON.parse(cachedCustomers));
      if (cachedProducts) setProducts(JSON.parse(cachedProducts));
      if (cachedSuppliers) setSuppliers(JSON.parse(cachedSuppliers));
      if (cachedInvoices) setInvoices(JSON.parse(cachedInvoices));
      if (cachedPayments) setPayments(JSON.parse(cachedPayments));
      if (cachedChangeLogs) setChangeLogs(JSON.parse(cachedChangeLogs));
      if (cachedSettings) setSettings(normalizeSystemSettings(JSON.parse(cachedSettings)));
    } catch (e) {
      console.warn("Could not read cached user data:", e);
    }

    const unsubscribers: (() => void)[] = [];

    // Background check for default settings (runs non-blocking to avoid stalling offline startup)
    const initializeCloudData = async () => {
      try {
        if (activeUserIdRef.current !== userId || !navigator.onLine) return;
        const settingsRef = doc(db, "users", userId, "settings", "general");
        const settingsSnap = await getDoc(settingsRef);
        if (!settingsSnap.exists() && activeUserIdRef.current === userId) {
          await setDoc(settingsRef, cleanForFirestore({ ...defaultSettings, userId }));
        }
      } catch (err) {
        console.info("Notice: Background settings initialization check:", err);
      }
    };
    initializeCloudData();

    // Attach real-time Firestore listeners immediately.
    // Thanks to Firestore Offline Persistence, listeners emit cached IndexedDB data in milliseconds.
    if (activeUserIdRef.current !== userId) return;

    // Helper to monitor pending write mutations across snapshots
    const checkSyncStatus = (snapshot: { metadata?: { hasPendingWrites?: boolean } }) => {
      if (snapshot.metadata?.hasPendingWrites) {
        setIsCloudSyncing(true);
      } else {
        setIsCloudSyncing(false);
      }
    };

    // 1. Folders Listener
    const unsubFolders = onSnapshot(
      collection(db, "users", userId, "folders"),
      (snapshot) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(snapshot);
        const items: CustomerFolder[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as CustomerFolder;
          items.push({ ...d, userId });
        });
        const sorted = items.sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
        setFolders(sorted);
        try {
          localStorage.setItem(getScopedKey("folders", userId), JSON.stringify(sorted));
        } catch {}
      },
      (err) => console.warn("Folders snapshot notice:", err)
    );
    unsubscribers.push(unsubFolders);

    // 2. Customers Listener
    const unsubCustomers = onSnapshot(
      collection(db, "users", userId, "customers"),
      (snapshot) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(snapshot);
        const items: Customer[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as Customer;
          items.push({ ...d, userId });
        });
        const sorted = items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        setCustomers(sorted);
        try {
          localStorage.setItem(getScopedKey("customers", userId), JSON.stringify(sorted));
        } catch {}
      },
      (err) => console.warn("Customers snapshot notice:", err)
    );
    unsubscribers.push(unsubCustomers);

    // 3. Products Listener
    const unsubProducts = onSnapshot(
      collection(db, "users", userId, "products"),
      (snapshot) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(snapshot);
        const items: Product[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as Product;
          items.push({ ...d, userId });
        });
        setProducts(items);
        try {
          localStorage.setItem(getScopedKey("products", userId), JSON.stringify(items));
        } catch {}
      },
      (err) => console.warn("Products snapshot notice:", err)
    );
    unsubscribers.push(unsubProducts);

    // Supplier directory and account transactions are synced independently from customer ledgers.
    const unsubSuppliers = onSnapshot(
      collection(db, "users", userId, "suppliers"),
      (snapshot) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(snapshot);
        const items: Supplier[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Supplier;
          items.push({ ...data, userId, transactions: Array.isArray(data.transactions) ? data.transactions : [] });
        });
        const sorted = items.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
        setSuppliers(sorted);
        try { localStorage.setItem(getScopedKey("suppliers", userId), JSON.stringify(sorted)); } catch {}
      },
      (err) => console.warn("Suppliers snapshot notice:", err)
    );
    unsubscribers.push(unsubSuppliers);

    // 4. Invoices Listener
    const unsubInvoices = onSnapshot(
      collection(db, "users", userId, "invoices"),
      (snapshot) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(snapshot);
        const items: Invoice[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as Invoice;
          items.push({ ...d, userId });
        });
        const sorted = items.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        setInvoices(sorted);
        try {
          localStorage.setItem(getScopedKey("invoices", userId), JSON.stringify(sorted));
        } catch {}
      },
      (err) => console.warn("Invoices snapshot notice:", err)
    );
    unsubscribers.push(unsubInvoices);

    // 5. Payments Listener
    const unsubPayments = onSnapshot(
      collection(db, "users", userId, "payments"),
      (snapshot) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(snapshot);
        const items: Payment[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as Payment;
          items.push({ ...d, userId });
        });
        const sorted = items.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        setPayments(sorted);
        try {
          localStorage.setItem(getScopedKey("payments", userId), JSON.stringify(sorted));
        } catch {}
      },
      (err) => console.warn("Payments snapshot notice:", err)
    );
    unsubscribers.push(unsubPayments);

    // 6. Settings Listener
    const unsubSettings = onSnapshot(
      doc(db, "users", userId, "settings", "general"),
      (docSnap) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(docSnap);
        if (docSnap.exists()) {
          const d = normalizeSystemSettings(docSnap.data() as SystemSettings);
          setSettings({ ...d, userId });
          try {
            localStorage.setItem(getScopedKey("settings", userId), JSON.stringify({ ...d, userId }));
          } catch {}
        } else {
          setSettings({ ...defaultSettings, userId });
        }
      },
      (err) => console.warn("Settings snapshot notice:", err)
    );
    unsubscribers.push(unsubSettings);

    // 7. Customer ChangeLogs Listener
    const unsubChangeLogs = onSnapshot(
      collection(db, "users", userId, "changeLogs"),
      (snapshot) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(snapshot);
        const items: CustomerChangeLogItem[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as CustomerChangeLogItem;
          items.push({ ...d, userId });
        });
        const sorted = items.sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
        setChangeLogs(sorted);
        try {
          localStorage.setItem(getScopedKey("change_logs", userId), JSON.stringify(sorted));
        } catch {}
      },
      (err) => console.warn("ChangeLogs snapshot notice:", err)
    );
    unsubscribers.push(unsubChangeLogs);

    // 8. Cloud Backups Listener
    const unsubBackups = onSnapshot(
      collection(db, "users", userId, "backups"),
      (snapshot) => {
        if (activeUserIdRef.current !== userId) return;
        checkSyncStatus(snapshot);
        const items: CloudBackupItem[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as CloudBackupItem;
          items.push({ ...d, userId });
        });
        const sorted = items.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setCloudBackups(sorted);
      },
      (err) => console.warn("Backups snapshot notice:", err)
    );
    unsubscribers.push(unsubBackups);

    // Finish initial loading state immediately since cache hydration is active
    setLoading(false);
    setIsCloudSyncing(false);

    return () => {
      activeUserIdRef.current = null;
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [currentUser]);

  // Firestore & local saving helpers
  const saveToFirestoreDoc = async (subcollection: string, docId: string, data: any, throwOnError = false) => {
    if (!currentUser) return;
    const path = `users/${currentUser.uid}/${subcollection}/${docId}`;
    try {
      await setDoc(doc(db, "users", currentUser.uid, subcollection, docId), cleanForFirestore({
        ...data,
        userId: currentUser.uid,
      }));
    } catch (err) {
      console.warn("Firestore save warning at path:", path, err);
      if (throwOnError) throw err;
    }
  };

  const deleteFromFirestoreDoc = async (subcollection: string, docId: string) => {
    if (!currentUser) return;
    const path = `users/${currentUser.uid}/${subcollection}/${docId}`;
    try {
      await deleteDoc(doc(db, "users", currentUser.uid, subcollection, docId));
    } catch (err) {
      console.warn("Firestore delete warning at path:", path, err);
    }
  };

  // Folders actions
  const addFolder = (folder: CustomerFolder | Omit<CustomerFolder, "id" | "createdAt">): CustomerFolder => {
    const newFolder: CustomerFolder = {
      ...folder,
      id: "id" in folder && folder.id ? folder.id : `folder-${Date.now()}`,
      createdAt: "createdAt" in folder && folder.createdAt ? folder.createdAt : new Date().toISOString(),
      parentId: folder.parentId || null,
      userId: currentUser?.uid,
    };

    setFolders((prev) => {
      const next = [...prev, newFolder];
      saveScopedStorage("folders", next);
      return next;
    });

    if (currentUser) {
      saveToFirestoreDoc("folders", newFolder.id, newFolder).catch((e) => console.error(e));
    }
    return newFolder;
  };

  const updateFolder = async (updated: CustomerFolder) => {
    const folderWithUser = { ...updated, userId: currentUser?.uid };
    setFolders((prev) => {
      const next = prev.map((f) => (f.id === updated.id ? folderWithUser : f));
      saveScopedStorage("folders", next);
      return next;
    });

    if (currentUser) {
      await saveToFirestoreDoc("folders", updated.id, folderWithUser);
    }
  };

  // Folders & Customers Trash / Soft Delete System
  const moveToTrashFolder = async (folderId: string) => {
    const now = new Date().toISOString();
    const idsToTrash = new Set<string>();

    let updatedFoldersSnapshot: CustomerFolder[] = [];
    setFolders((prevFolders) => {
      const gatherChildren = (id: string) => {
        idsToTrash.add(id);
        prevFolders
          .filter((f) => f.parentId === id || f.originalParentId === id)
          .forEach((child) => gatherChildren(child.id));
      };
      gatherChildren(folderId);

      const next = prevFolders.map((f) => {
        if (idsToTrash.has(f.id)) {
          return {
            ...f,
            isDeleted: true,
            deletedAt: now,
            originalParentId: f.originalParentId !== undefined ? f.originalParentId : (f.parentId || null),
            userId: currentUser?.uid,
          };
        }
        return f;
      });
      updatedFoldersSnapshot = next;
      saveScopedStorage("folders", next);
      return next;
    });

    let updatedCustomersSnapshot: Customer[] = [];
    setCustomers((prevCustomers) => {
      const next = prevCustomers.map((c) => {
        if (c.folderId && idsToTrash.has(c.folderId)) {
          return {
            ...c,
            isDeleted: true,
            deletedAt: now,
            originalFolderId: c.originalFolderId !== undefined ? c.originalFolderId : (c.folderId || null),
            userId: currentUser?.uid,
          };
        }
        return c;
      });
      updatedCustomersSnapshot = next;
      saveScopedStorage("customers", next);
      return next;
    });

    if (currentUser) {
      try {
        for (const f of updatedFoldersSnapshot.filter((x) => idsToTrash.has(x.id))) {
          await saveToFirestoreDoc("folders", f.id, f);
        }
        for (const c of updatedCustomersSnapshot.filter((x) => x.folderId && idsToTrash.has(x.folderId))) {
          await saveToFirestoreDoc("customers", c.id, c);
        }
      } catch (err) {
        console.warn("Firestore sync warning during moveToTrashFolder:", err);
      }
    }
  };

  const deleteFolder = moveToTrashFolder;

  const restoreFolder = async (folderId: string) => {
    let idsToRestore = new Set<string>();
    let allFolderIdsToRestore = new Set<string>();
    let updatedFoldersSnapshot: CustomerFolder[] = [];

    setFolders((prevFolders) => {
      const targetF = prevFolders.find((f) => f.id === folderId);
      if (!targetF) return prevFolders;

      const gatherChildren = (id: string) => {
        idsToRestore.add(id);
        prevFolders
          .filter((f) => f.parentId === id || f.originalParentId === id)
          .forEach((child) => gatherChildren(child.id));
      };
      gatherChildren(folderId);

      // Also restore parent chain if parent folder was also in trash
      let currentParentId = targetF.originalParentId || targetF.parentId || null;
      const parentFoldersToRestore = new Set<string>();
      while (currentParentId) {
        const pFolder = prevFolders.find((f) => f.id === currentParentId);
        if (pFolder && pFolder.isDeleted) {
          parentFoldersToRestore.add(pFolder.id);
          currentParentId = pFolder.originalParentId || pFolder.parentId || null;
        } else {
          break;
        }
      }

      allFolderIdsToRestore = new Set([...idsToRestore, ...parentFoldersToRestore]);

      const next = prevFolders.map((f) => {
        if (allFolderIdsToRestore.has(f.id)) {
          return {
            ...f,
            isDeleted: false,
            deletedAt: undefined,
            parentId: f.originalParentId !== undefined ? f.originalParentId : f.parentId,
            userId: currentUser?.uid,
          };
        }
        return f;
      });
      updatedFoldersSnapshot = next;
      saveScopedStorage("folders", next);
      return next;
    });

    let updatedCustomersSnapshot: Customer[] = [];
    setCustomers((prevCustomers) => {
      const next = prevCustomers.map((c) => {
        if (c.isDeleted && ((c.folderId && allFolderIdsToRestore.has(c.folderId)) || (c.originalFolderId && allFolderIdsToRestore.has(c.originalFolderId)))) {
          return {
            ...c,
            isDeleted: false,
            deletedAt: undefined,
            folderId: c.originalFolderId || c.folderId,
            userId: currentUser?.uid,
          };
        }
        return c;
      });
      updatedCustomersSnapshot = next;
      saveScopedStorage("customers", next);
      return next;
    });

    if (currentUser) {
      try {
        for (const f of updatedFoldersSnapshot.filter((x) => allFolderIdsToRestore.has(x.id))) {
          await saveToFirestoreDoc("folders", f.id, f);
        }
        for (const c of updatedCustomersSnapshot.filter((x) => x.folderId && allFolderIdsToRestore.has(x.folderId))) {
          await saveToFirestoreDoc("customers", c.id, c);
        }
      } catch (err) {
        console.warn("Firestore sync warning during restoreFolder:", err);
      }
    }
  };

  const permanentDeleteFolder = async (folderId: string) => {
    const idsToDelete = new Set<string>();

    setFolders((prevFolders) => {
      const gatherChildren = (id: string) => {
        idsToDelete.add(id);
        prevFolders
          .filter((f) => f.parentId === id || f.originalParentId === id)
          .forEach((child) => gatherChildren(child.id));
      };
      gatherChildren(folderId);

      const next = prevFolders.filter((f) => !idsToDelete.has(f.id));
      saveScopedStorage("folders", next);
      return next;
    });

    let remainingCustomersSnapshot: Customer[] = [];
    setCustomers((prevCustomers) => {
      const next = prevCustomers.filter((c) => {
        const isInside = (c.folderId && idsToDelete.has(c.folderId)) || (c.originalFolderId && idsToDelete.has(c.originalFolderId));
        return !(isInside && c.isDeleted);
      }).map((c) => {
        if ((c.folderId && idsToDelete.has(c.folderId)) || (c.originalFolderId && idsToDelete.has(c.originalFolderId))) {
          return { ...c, folderId: undefined, originalFolderId: null };
        }
        return c;
      });
      remainingCustomersSnapshot = next;
      saveScopedStorage("customers", next);
      return next;
    });

    if (currentUser) {
      try {
        for (const id of Array.from(idsToDelete)) {
          await deleteFromFirestoreDoc("folders", id);
        }
        for (const c of remainingCustomersSnapshot) {
          if (!c.folderId) {
            await saveToFirestoreDoc("customers", c.id, c);
          }
        }
      } catch (err) {
        console.warn("Firestore sync warning during permanentDeleteFolder:", err);
      }
    }
  };

  const reorderFolders = async (newFolders: CustomerFolder[]) => {
    setFolders(newFolders);
    saveScopedStorage("folders", newFolders);
    if (currentUser) {
      for (const f of newFolders) {
        await saveToFirestoreDoc("folders", f.id, f);
      }
    }
  };

  // Customers actions
  const addCustomer = (customer: Omit<Customer, "id" | "createdAt">): Customer => {
    const id = `cust-${Date.now()}`;
    const createdAt = new Date().toISOString();
    const accountingCategory: AccountingSheetCategory = {
      id: `accounting-category-${id}-default`, ownerAccountId: id, name: "تصنيف 1",
    };
    const initialSheet: AccountingSheet = {
      id: `accounting-sheet-${id}-default`, ownerAccountId: id, name: "فاتورة 1",
      categoryId: accountingCategory.id, rows: [], createdAt,
    };
    const accountingCategories = customer.accountingSheetCategories?.length ? customer.accountingSheetCategories : [accountingCategory];
    const accountingSheets = customer.accountingSheets?.length
      ? [...customer.accountingSheets]
      : [{ ...initialSheet, categoryId: accountingCategories[0]?.id || accountingCategory.id,rows:customer.accountingSheetRows||[] }];
    if(customer.openingBalance&&!customer.posWalkIn&&!accountingSheets.some(s=>s.rows.some(r=>r.id==="opening-"+id))){
      const amount=customer.openingBalance;
      const opening={id:"opening-"+id,openingBalance:true,details:"رصيد افتتاحي",quantity:0,unit:"",unitPrice:amount,total:amount,createdAt};
      accountingSheets[0]={...accountingSheets[0],rows:[opening,...accountingSheets[0].rows]};
    }
    const newCustomer: Customer = {
      ...customer,
      id,
      createdAt,
      userId: currentUser?.uid,
      accountingSheets,
      accountingSheetCategories: accountingCategories,
      activeAccountingSheetId: customer.activeAccountingSheetId || accountingSheets[0]?.id,
      accountingSheetRows: accountingSheets.flatMap(sheet => Array.isArray(sheet.rows) ? sheet.rows : []),
    };
    setCustomers((prev) => {
      const next = [newCustomer, ...prev];
      saveScopedStorage("customers", next);
      return next;
    });

    if (currentUser) {
      // Notify only after the customer write has completed successfully.
      // A failed or cancelled save must never announce a customer that was not saved.
      void saveToFirestoreDoc("customers", newCustomer.id, newCustomer)
        .then(() =>
          dispatchCustomerAddedNotification(currentUser.uid, {
            operationId: `cust_add_${newCustomer.id}`,
            customerId: newCustomer.id,
            customerName: newCustomer.name,
            phone: newCustomer.phone,
            address: newCustomer.address,
          })
        )
        .catch((e) => console.warn("Customer save/notification failed; no notification was sent:", e));
    }
    return newCustomer;
  };

  const updateCustomer = async (updated: Customer,options?:{postAccountingStock?:boolean}):Promise<void> => {
    const local=latestState.current,prior=local.customers.find(c=>c.id===updated.id);
    const uid=currentUser?.uid,post=!!options?.postAccountingStock;
    if(prior?.deletedAccountingSheets)updated={...updated,deletedAccountingSheets:prior.deletedAccountingSheets};
    if(post&&!prior)throw Error("لم تُحمّل بيانات العميل بعد. أعد فتح الفاتورة.");
    const changed=prior&&(post||accountingVersion(prior)!==accountingVersion(updated));
    if(prior&&changed){
      const op=createUniqueRecordId("sheet-stock"),at=new Date().toISOString();
      const protectedSheet=getCustomerAccountingSheets(prior).some(s=>s.invoiceMovements?.length||s.salesReturns?.length||s.rows.some(r=>r.stockPostedQuantity)||s.invoiceExtras?.installmentPayments?.some(p=>p.returnSettlement));
      const result=prepareEmbeddedStockSave(prior,updated,local.products,op,at,post);
      // A new blank invoice must not appear saved locally before a rejected write.
      // Use the same version check as stock changes without posting stock.
      const creatingInvoice=updated.accountingSheets?.some(sheet=>
        sheet.id===updated.activeAccountingSheetId&&!sheet.rows.length&&
        !prior.accountingSheets?.some(old=>old.id===sheet.id));
      if(uid&&(post||creatingInvoice||protectedSheet||result.products.length)){
        const ref=doc(db,"users",uid,"customers",updated.id);
        const committed=await runTransaction(db,async tx=>{
          const snap=await tx.get(ref);if(!snap.exists())throw Error("العميل غير موجود.");
          const remote={...snap.data(),id:updated.id} as Customer;
          if(accountingVersion(remote)!==accountingVersion(prior))throw Error("تغيّرت بيانات الدفتر على جهاز آخر. أعد فتح الفاتورة وراجع التعديلات.");
          const ids=[...new Set(result.products.map(p=>p.id))];
          const snapshots=await Promise.all(ids.map(id=>tx.get(doc(db,"users",uid,"products",id))));
          const actual=snapshots.filter(s=>s.exists()).map(s=>({...s.data(),id:s.id} as Product));
          const prepared=prepareEmbeddedStockSave(remote,{...remote,accountingSheets:result.customer.accountingSheets,
            accountingSheetRows:result.customer.accountingSheetRows,accountingSheetCategories:updated.accountingSheetCategories,
            activeAccountingSheetId:updated.activeAccountingSheetId,verticalLedgerCategories:updated.verticalLedgerCategories} as Customer,actual,op,at,post);
          tx.update(ref,cleanForFirestore({accountingSheets:prepared.customer.accountingSheets,accountingSheetRows:prepared.customer.accountingSheetRows,
            accountingSheetCategories:prepared.customer.accountingSheetCategories,activeAccountingSheetId:prepared.customer.activeAccountingSheetId,
            verticalLedgerCategories:prepared.customer.verticalLedgerCategories}));
          for(const p of prepared.products)tx.update(doc(db,"users",uid,"products",p.id),cleanForFirestore({quantity:p.quantity,stockMovements:p.stockMovements}));
          return prepared;
        });
        // Apply the committed records immediately so reopening a draft cannot post twice.
        if(activeUserIdRef.current===uid){
          const nextCustomers=latestState.current.customers.map(c=>c.id===committed.customer.id?committed.customer:c);
          const byId=new Map(committed.products.map(p=>[p.id,p]));
          const nextProducts=latestState.current.products.map(p=>byId.get(p.id)||p);
          latestState.current.customers=nextCustomers;latestState.current.products=nextProducts;
          setCustomers(nextCustomers);setProducts(nextProducts);saveScopedStorage("customers",nextCustomers);saveScopedStorage("products",nextProducts);
        }
        return;
      }
      if(!uid){
        const nextCustomers=local.customers.map(c=>c.id===updated.id?result.customer:c);
        const byId=new Map(result.products.map(p=>[p.id,p])),nextProducts=local.products.map(p=>byId.get(p.id)||p);
        commitGuestAccountingMutation(localStorage,{customers:[result.customer],products:result.products},{customers:nextCustomers,...(byId.size?{products:nextProducts}:{})});
        local.customers=nextCustomers;local.products=nextProducts;setCustomers(nextCustomers);setProducts(nextProducts);return;
      }
      updated=result.customer;
    }
    const custWithUser = { ...updated, userId: uid };
    latestState.current.customers=latestState.current.customers.map(c=>c.id===updated.id?custWithUser:c);
    setCustomers((prev) => {
      const next = prev.map((c) => (c.id === updated.id ? custWithUser : c));
      saveScopedStorage("customers", next);
      return next;
    });
    if (uid) {
      // Profile edits must not overwrite independently committed accounting sheets.
      if(prior&&!changed){
        const {accountingSheets:_s,accountingSheetRows:_r,accountingSheetPayments:_p,deletedAccountingSheets:_a,...profile}=custWithUser;
        await setDoc(doc(db,"users",uid,"customers",updated.id),cleanForFirestore(profile),{merge:true});
      }else await saveToFirestoreDoc("customers", updated.id, custWithUser, true);
    }
  };

  const moveToTrashCustomer = async (id: string) => {
    const now = new Date().toISOString();
    let targetCustomerSnapshot: Customer | undefined;

    setCustomers((prevCustomers) => {
      const next = prevCustomers.map((c) => {
        if (c.id === id) {
          const updated = {
            ...c,
            isDeleted: true,
            deletedAt: now,
            originalFolderId: c.originalFolderId !== undefined ? c.originalFolderId : (c.folderId || null),
            userId: currentUser?.uid,
          };
          targetCustomerSnapshot = updated;
          return updated;
        }
        return c;
      });
      saveScopedStorage("customers", next);
      return next;
    });

    if (currentUser) {
      try {
        const target = targetCustomerSnapshot || customers.find((c) => c.id === id);
        if (target) {
          await saveToFirestoreDoc("customers", target.id, target);
        }
      } catch (err) {
        console.warn("Firestore sync warning during moveToTrashCustomer:", err);
      }
    }
  };

  const deleteCustomer = moveToTrashCustomer;

  const restoreCustomer = async (id: string) => {
    let foldersToRestore = new Set<string>();
    let updatedFoldersSnapshot: CustomerFolder[] = [];

    setCustomers((prevCustomers) => {
      const targetC = prevCustomers.find((c) => c.id === id);
      if (!targetC) return prevCustomers;

      const origFolderId = targetC.originalFolderId || targetC.folderId;
      if (origFolderId) {
        let curr: string | null = origFolderId;
        while (curr) {
          const f = folders.find((x) => x.id === curr);
          if (f && f.isDeleted) {
            foldersToRestore.add(f.id);
            curr = f.originalParentId || f.parentId || null;
          } else {
            break;
          }
        }
      }

      const next = prevCustomers.map((c) => {
        if (c.id === id) {
          return {
            ...c,
            isDeleted: false,
            deletedAt: undefined,
            folderId: c.originalFolderId !== undefined ? (c.originalFolderId || undefined) : c.folderId,
            userId: currentUser?.uid,
          };
        }
        return c;
      });
      saveScopedStorage("customers", next);
      return next;
    });

    if (foldersToRestore.size > 0) {
      setFolders((prevFolders) => {
        const next = prevFolders.map((f) => {
          if (foldersToRestore.has(f.id)) {
            return {
              ...f,
              isDeleted: false,
              deletedAt: undefined,
              parentId: f.originalParentId !== undefined ? f.originalParentId : f.parentId,
              userId: currentUser?.uid,
            };
          }
          return f;
        });
        updatedFoldersSnapshot = next;
        saveScopedStorage("folders", next);
        return next;
      });
    }

    if (currentUser) {
      try {
        for (const f of updatedFoldersSnapshot.filter((x) => foldersToRestore.has(x.id))) {
          await saveToFirestoreDoc("folders", f.id, f);
        }
        const updatedTarget = customers.find((c) => c.id === id);
        if (updatedTarget) {
          await saveToFirestoreDoc("customers", updatedTarget.id, {
            ...updatedTarget,
            isDeleted: false,
            deletedAt: undefined,
            folderId: updatedTarget.originalFolderId !== undefined ? (updatedTarget.originalFolderId || undefined) : updatedTarget.folderId,
            userId: currentUser.uid,
          });
        }
      } catch (err) {
        console.warn("Firestore sync warning during restoreCustomer:", err);
      }
    }
  };

  const permanentDeleteCustomer = async (id: string) => {
    setCustomers((prev) => {
      const next = prev.filter((c) => c.id !== id);
      saveScopedStorage("customers", next);
      return next;
    });

    setInvoices((prev) => {
      const next = prev.filter((inv) => inv.customerId !== id);
      saveScopedStorage("invoices", next);
      return next;
    });

    setPayments((prev) => {
      const next = prev.filter((p) => p.customerId !== id);
      saveScopedStorage("payments", next);
      return next;
    });

    if (currentUser) {
      try {
        await deleteFromFirestoreDoc("customers", id);
        const invoicesToDelete = invoices.filter((inv) => inv.customerId === id);
        for (const inv of invoicesToDelete) {
          await deleteFromFirestoreDoc("invoices", inv.id);
        }
        const paymentsToDelete = payments.filter((p) => p.customerId === id);
        for (const p of paymentsToDelete) {
          await deleteFromFirestoreDoc("payments", p.id);
        }
      } catch (err) {
        console.warn("Firestore sync warning during permanentDeleteCustomer:", err);
      }
    }
  };

  // Batch operations for Trash
  const batchMoveToTrash = async (folderIds: string[], customerIds: string[]) => {
    for (const fId of folderIds) {
      await moveToTrashFolder(fId);
    }
    for (const cId of customerIds) {
      await moveToTrashCustomer(cId);
    }
  };

  const batchRestore = async (folderIds: string[], customerIds: string[]) => {
    for (const fId of folderIds) {
      await restoreFolder(fId);
    }
    for (const cId of customerIds) {
      await restoreCustomer(cId);
    }
  };

  const batchPermanentDelete = async (folderIds: string[], customerIds: string[]) => {
    for (const fId of folderIds) {
      await permanentDeleteFolder(fId);
    }
    for (const cId of customerIds) {
      await permanentDeleteCustomer(cId);
    }
  };

  const emptyTrash = async () => {
    const deletedFolderIds = folders.filter((f) => f.isDeleted).map((f) => f.id);
    const deletedCustomerIds = customers.filter((c) => c.isDeleted).map((c) => c.id);
    await batchPermanentDelete(deletedFolderIds, deletedCustomerIds);
  };

  const restoreAllTrash = async () => {
    const deletedFolderIds = folders.filter((f) => f.isDeleted).map((f) => f.id);
    const deletedCustomerIds = customers.filter((c) => c.isDeleted).map((c) => c.id);
    await batchRestore(deletedFolderIds, deletedCustomerIds);
  };

  // Products actions
  const addProduct = (product: Omit<Product, "id">): Product => {
    const newProduct: Product = {
      ...product,
      id: createUniqueRecordId("prod"),
      userId: currentUser?.uid,
    };
    setProducts((prev) => {
      const next = [newProduct, ...prev];
      saveScopedStorage("products", next);
      return next;
    });

    if (currentUser) {
      saveToFirestoreDoc("products", newProduct.id, newProduct).catch((e) => console.error(e));
    }
    return newProduct;
  };

  const updateProduct = async (updated: Product) => {
    const previous = latestState.current.products.find(product => product.id === updated.id);
    const recorded = recordProductPriceChange(previous, updated, new Date().toISOString(), createUniqueRecordId("price"));
    const prodWithUser = { ...recorded, userId: currentUser?.uid };
    latestState.current.products = latestState.current.products.map(product => product.id === updated.id ? prodWithUser : product);
    setProducts((prev) => {
      const next = prev.map((p) => (p.id === updated.id ? prodWithUser : p));
      saveScopedStorage("products", next);
      return next;
    });

    if (currentUser) {
      await saveToFirestoreDoc("products", updated.id, prodWithUser);
    }
  };

  const saveProductOperations = async (id: string, patch: ProductOperationPatch): Promise<"local" | "synced" | "pending"> => {
    const uid = currentUser?.uid;
    const product = latestState.current.products.find((entry) => entry.id === id && !entry.isDeleted);
    if (!product) throw new Error("الصنف غير متاح.");
    if (!uid) {
      const next = latestState.current.products.map((entry) => entry.id === id ? { ...entry, ...patch } : entry);
      localStorage.setItem(getScopedKey("products", null), JSON.stringify(next));
      latestState.current.products = next;
      setProducts(next);
      return "local";
    }
    // Update just the edited fields. A simultaneous sale must not lose its stock movement.
    const write = updateDoc(doc(db, "users", uid, "products", id), patch);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        write.then(() => "synced" as const),
        new Promise<"pending">((resolve) => { timer = setTimeout(() => resolve("pending"), 1800); }),
      ]);
      if (result === "pending") void write.catch((error) => console.warn("Product settings sync failed:", error));
      return result;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  const saveStockCount = async (id: string, expected: number, counted: number, reason: string): Promise<void> => {
    const count = { id: createUniqueRecordId("stock-count"), at: new Date().toISOString(), expected, counted, reason };
    const uid = currentUser?.uid;
    if (uid) {
      const ref = doc(db, "users", uid, "products", id);
      await runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("الصنف غير متاح.");
        tx.update(ref, stockCountPatch(snap.data() as Product, count));
      });
      return;
    }
    const state = latestState.current;
    const product = state.products.find(p => p.id === id);
    if (!product) throw new Error("الصنف غير متاح.");
    const patch = stockCountPatch(product, count);
    const next = state.products.map(p => p.id === id ? { ...p, ...patch } : p);
    localStorage.setItem(getScopedKey("products", null), JSON.stringify(next));
    state.products = next;
    setProducts(next);
  };

  const deleteProduct = async (id: string) => {
    setProducts((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveScopedStorage("products", next);
      return next;
    });

    if (currentUser) {
      await deleteFromFirestoreDoc("products", id);
    }
  };

  // Supplier directory and each supplier's purchase/payment account.
  const addSupplier = (supplier: Omit<Supplier, "id" | "createdAt" | "transactions">): Supplier => {
    const id = createUniqueRecordId("supplier");
    const createdAt = new Date().toISOString();
    const accountingCategory: AccountingSheetCategory = { id: `accounting-category-${id}-default`, ownerAccountId: id, name: "تصنيف 1" };
    const verticalCategory: AccountingSheetCategory = { id: `vertical-category-${id}-default`, ownerAccountId: id, name: "تصنيف 1" };
    const accountingCategories = supplier.accountingSheetCategories?.length ? supplier.accountingSheetCategories : [accountingCategory];
    const verticalCategories = supplier.verticalLedgerCategories?.length ? supplier.verticalLedgerCategories : [verticalCategory];
    const accountingSheets = supplier.accountingSheets?.length ? supplier.accountingSheets : [{
      id: `accounting-sheet-${id}-default`, ownerAccountId: id, name: "القائمة الحسابية 1",
      categoryId: accountingCategories[0]?.id || accountingCategory.id, rows: [], createdAt,
    }];
    const ledgerInvoices = supplier.ledgerInvoices?.length ? supplier.ledgerInvoices : [{
      id: `supplier-ledger-${id}-default`, invoiceNumber: `SUP-${Date.now().toString().slice(-6)}`,
      displayName: "كشف الحساب 1", verticalCategoryId: verticalCategories[0]?.id || verticalCategory.id,
      date: createdAt.slice(0, 10), customerId: id, customerName: supplier.name,
      customerPhone: supplier.phone || "", customerAddress: supplier.address || "", items: [],
      grandTotal: 0, paidAmount: 0, remainingAmount: 0, notes: "", employeeName: "المحاسب",
      signature: "", createdAt, userId: currentUser?.uid,
    }];
    const nextSupplier: Supplier = {
      ...supplier, id, userId: currentUser?.uid, createdAt, transactions: [],
      accountingSheetCategories: accountingCategories, verticalLedgerCategories: verticalCategories,
      accountingSheets, accountingSheetRows: accountingSheets.flatMap(sheet => Array.isArray(sheet.rows) ? sheet.rows : []),
      activeAccountingSheetId: supplier.activeAccountingSheetId || accountingSheets[0]?.id,
      ledgerInvoices,
    };
    latestState.current.suppliers = [nextSupplier, ...latestState.current.suppliers];
    setSuppliers((prev) => {
      const next = [nextSupplier, ...prev];
      saveScopedStorage("suppliers", next);
      return next;
    });
    if (currentUser) saveToFirestoreDoc("suppliers", nextSupplier.id, nextSupplier).catch((error) => console.error(error));
    return nextSupplier;
  };

  const updateSupplier = async (supplier: Supplier) => {
    const prior = latestState.current.suppliers.find(item => item.id === supplier.id);
    const updated = { ...supplier, purchaseOrders: prior?.purchaseOrders ?? supplier.purchaseOrders, userId: currentUser?.uid, transactions: Array.isArray(supplier.transactions) ? supplier.transactions : [] };
    latestState.current.suppliers = latestState.current.suppliers.map((item) => item.id === updated.id ? updated : item);
    setSuppliers((prev) => {
      const next = prev.map((item) => item.id === updated.id ? updated : item);
      saveScopedStorage("suppliers", next);
      return next;
    });
    if (currentUser) {
      // Legacy edits must not replace the separately managed purchase order list.
      const { purchaseOrders: _keep, ...legacyFields } = updated;
      await setDoc(doc(db, "users", currentUser.uid, "suppliers", updated.id), cleanForFirestore(legacyFields), { mergeFields: Object.keys(legacyFields) });
    }
  };

  const savePurchaseAction = async (supplierId: string, action: PurchaseAction) => {
    const uid = currentUser?.uid;
    if (uid) {
      const supplierRef = doc(db, "users", uid, "suppliers", supplierId);
      await runTransaction(db, async tx => {
        const snap = await tx.get(supplierRef);
        if (!snap.exists()) throw new Error("المورد غير موجود.");
        const supplier = { ...snap.data(), id: supplierId } as Supplier;
        const productIds = action.type === "create" ? action.lines.map(l => l.productId)
          : "quantities" in action ? Object.keys(action.quantities) : [];
        const snapshots = await Promise.all([...new Set(productIds)].map(id => tx.get(doc(db, "users", uid, "products", id))));
        const products = snapshots.filter(s => s.exists()).map(s => ({ ...s.data(), id: s.id } as Product));
        const result = applyPurchaseAction(supplier, products, action);
        if (result.orders !== supplier.purchaseOrders) tx.update(supplierRef, { purchaseOrders: result.orders });
        for (const product of result.products) {
          tx.update(doc(db, "users", uid, "products", product.id), { quantity: product.quantity, stockMovements: product.stockMovements });
        }
      });
      return;
    }

    const state = latestState.current;
    const supplier = state.suppliers.find(item => item.id === supplierId);
    if (!supplier) throw new Error("المورد غير موجود.");
    const result = applyPurchaseAction(supplier, state.products, action);
    const nextSuppliers = state.suppliers.map(item => item.id === supplierId ? { ...item, purchaseOrders: result.orders } : item);
    const updates = new Map(result.products.map(p => [p.id, p]));
    const nextProducts = state.products.map(p => updates.get(p.id) ?? p);
    const supplierKey = getScopedKey("suppliers", null), productKey = getScopedKey("products", null);
    const previousSuppliers = localStorage.getItem(supplierKey);
    localStorage.setItem(supplierKey, JSON.stringify(nextSuppliers));
    try {
      if (updates.size) localStorage.setItem(productKey, JSON.stringify(nextProducts));
    } catch (error) {
      if (previousSuppliers === null) localStorage.removeItem(supplierKey);
      else localStorage.setItem(supplierKey, previousSuppliers);
      throw error;
    }
    state.suppliers = nextSuppliers;
    state.products = nextProducts;
    setSuppliers(nextSuppliers);
    if (updates.size) setProducts(nextProducts);
  };

  const savePurchaseRequest = async (action: RequestAction): Promise<PurchaseRequest> => {
    const uid = currentUser?.uid;
    if (uid) {
      const requestRef = doc(db, "users", uid, "purchaseRequests", action.id);
      return runTransaction(db, async tx => {
        const requestSnap = await tx.get(requestRef);
        const prior = requestSnap.exists() ? requestSnap.data() as PurchaseRequest : undefined;
        const supplierId = action.type === "quote" ? action.supplierId
          : action.type === "convert" ? prior?.quotes.find(q => q.id === action.quoteId)?.supplierId : undefined;
        const supplierRef = supplierId ? doc(db, "users", uid, "suppliers", supplierId) : undefined;
        const supplierSnap = supplierRef && await tx.get(supplierRef);
        const supplier = supplierSnap?.exists() ? { ...supplierSnap.data(), id: supplierId } as Supplier : undefined;
        const ids = action.type === "create" ? action.lines.map(l => l.productId)
          : action.type === "convert" && !prior?.choice ? prior?.lines.map(l => l.productId) ?? [] : [];
        const productSnaps = await Promise.all([...new Set(ids)].map(id => tx.get(doc(db, "users", uid, "products", id))));
        const products = productSnaps.filter(s => s.exists()).map(s => ({ ...s.data(), id: s.id } as Product));
        const result = applyRequestAction(prior, products, supplier, action);
        if (result.request !== prior) tx.set(requestRef, result.request);
        if (result.orders && supplierRef) tx.update(supplierRef, { purchaseOrders: result.orders });
        return result.request;
      });
    }
    const requests = readLocalRequests();
    const prior = requests.find(r => r.id === action.id);
    const state = latestState.current;
    const supplierId = action.type === "quote" ? action.supplierId
      : action.type === "convert" ? prior?.quotes.find(q => q.id === action.quoteId)?.supplierId : undefined;
    const supplier = state.suppliers.find(s => s.id === supplierId);
    const result = applyRequestAction(prior, state.products, supplier, action);
    if (result.request === prior) return prior;
    const nextRequests = prior ? requests.map(r => r.id === prior.id ? result.request : r) : [result.request, ...requests];
    if (result.orders) {
      const nextSuppliers = state.suppliers.map(s => s.id === supplierId ? { ...s, purchaseOrders: result.orders } : s);
      const supplierKey = getScopedKey("suppliers", null);
      const previous = localStorage.getItem(supplierKey);
      localStorage.setItem(supplierKey, JSON.stringify(nextSuppliers));
      try { localStorage.setItem(REQUEST_STORAGE_KEY, JSON.stringify(nextRequests)); }
      catch (error) {
        if (previous == null) localStorage.removeItem(supplierKey);
        else localStorage.setItem(supplierKey, previous);
        throw error;
      }
      state.suppliers = nextSuppliers;
      setSuppliers(nextSuppliers);
    } else localStorage.setItem(REQUEST_STORAGE_KEY, JSON.stringify(nextRequests));
    return result.request;
  };

  const deleteSupplier = async (id: string) => {
    const supplier = latestState.current.suppliers.find((item) => item.id === id);
    if (supplier) await updateSupplier({ ...supplier, isDeleted: true });
  };

  // Invoices actions
  const addInvoice = (invoice: Omit<Invoice, "id" | "createdAt">): Invoice => {
    const invoiceId = `inv-${Date.now()}`;
    const sourceItems = Array.isArray(invoice.items) ? invoice.items : [];
    const recordedPaymentAmount = sourceItems.reduce((sum, item) =>
      sum + (item.isSeparator ? Number(item.paidAmount) || 0 : item.isPaymentRow ? Number(item.total || item.unitPrice) || 0 : 0), 0);
    const missingLedgerPayment = Math.max(0, (Number(invoice.paidAmount) || 0) - recordedPaymentAmount);
    const ledgerItems = missingLedgerPayment > 0
      ? [...sourceItems, {
          id: `initial-payment-${invoiceId}`,
          details: "التسديد",
          quantity: 1,
          unitPrice: missingLedgerPayment,
          total: missingLedgerPayment,
          isPaymentRow: true,
          paidDate: invoice.date,
          paidNote: invoice.initialPaymentMethod ? `دفعة مقدمة · ${invoice.initialPaymentMethod}` : "دفعة مقدمة مع الفاتورة",
        }]
      : sourceItems;
    const newInvoice: Invoice = {
      ...invoice,
      items: ledgerItems,
      id: invoiceId,
      createdAt: new Date().toISOString(),
      userId: currentUser?.uid,
    };

    if (newInvoice.printSnapshot && !currentUser) {
      // A visual design can contain images. Reject a full guest store before
      // committing the sale or changing stock instead of issuing a volatile invoice.
      try { localStorage.setItem(getScopedKey("invoices"), JSON.stringify([newInvoice, ...invoices])); }
      catch { throw Error("مساحة حفظ الفواتير على الجهاز غير كافية. لم تُسجل الفاتورة أو تُخصم البضاعة."); }
    }

    setInvoices((prev) => {
      const next = [newInvoice, ...prev];
      saveScopedStorage("invoices", next);
      return next;
    });

    if (currentUser) {
      saveToFirestoreDoc("invoices", newInvoice.id, newInvoice).catch((e) => console.error(e));
    }

    // Update stock and record each linked sale in the product movement history.
    if (!newInvoice.inventoryDeductedByOrder) {
      const updatedProducts = [...products];
      let productsChanged = false;
      newInvoice.items.forEach((item) => {
        if (!item.productId || item.isSeparator || item.isPaymentRow || item.isRemainingRow) return;
        const prodIndex = updatedProducts.findIndex((p) => p.id === item.productId);
        if (prodIndex < 0) return;
        const product = updatedProducts[prodIndex];
        const soldQuantity = Math.max(0, Number(item.quantity) || 0);
        const movement: ProductStockMovement = {
          id: `sale-${newInvoice.id}-${item.id}-${Date.now()}`,
          type: "sale",
          quantity: -soldQuantity,
          createdAt: newInvoice.createdAt,
          note: `بيع من الفاتورة رقم ${newInvoice.invoiceNumber || ""}`.trim(),
          referenceId: newInvoice.id,
          customerName: newInvoice.customerName,
          unitCost: Number(product.purchasePrice) || 0,
        };
        updatedProducts[prodIndex] = {
          ...product,
          quantity: Math.max(0, (Number(product.quantity) || 0) - soldQuantity),
          stockMovements: [movement, ...(product.stockMovements || [])].slice(0, 250),
        };
        productsChanged = true;
      });

      if (productsChanged) {
        setProducts(updatedProducts);
        saveScopedStorage("products", updatedProducts);
        if (currentUser) {
          for (const p of updatedProducts) {
            saveToFirestoreDoc("products", p.id, p).catch((e) => console.error(e));
          }
        }
      }
    }

    // Initial amounts are already represented by payment rows in the debt ledger.
    // 🔔 Trigger Notification for Event 1: إضافة دين أو قيد جديد
    if (currentUser) {
      const custName = newInvoice.customerName || "عميل";
      const grandAmt = formatThousands(Number(newInvoice.grandTotal || 0));
      const curr = settings?.currency || "د.ع";
      const itemsCount = (newInvoice.items || []).filter((it) => !it.isSeparator && !it.isPaymentRow && !it.isRemainingRow).length;
      const itemsDesc = itemsCount > 0 ? ` (${itemsCount} مادة)` : "";

      dispatchAccountingNotification(currentUser.uid, {
        id: `notif_debt_${newInvoice.id}`,
        title: `قيد دين جديد: ${custName}`,
        body: `تم تسجيل دين جديد بقيمة ${grandAmt} ${curr}${itemsDesc} في القائمة رقم ${newInvoice.invoiceNumber || ""}`.trim(),
        category: "debts",
        data: {
          invoiceId: newInvoice.id,
          customerId: newInvoice.customerId,
          customerName: custName,
          amount: newInvoice.grandTotal,
          type: "new_debt",
        },
      }).catch((e) => console.warn("Failed to dispatch invoice notification:", e));
    }

    return newInvoice;
  };

  const validateReturnSession = (stamp:Stamp|undefined,session:Session|undefined) => {
    if(stamp?.session&&(!session||session.closed||session.device!==stamp.device))throw Error("جلسة نقطة البيع تغيرت أو أُغلقت. أعد فتح المرتجع.");
  };
  const localReturnSession=(stamp:Stamp|undefined)=>{
    if(!stamp?.session)return;
    const records:PosRecord[]=JSON.parse(localStorage.getItem("master-pos-v1:guest")||"[]");
    validateReturnSession(stamp,records.find(r=>r.kind==="session"&&r.id===stamp.session) as Session|undefined);
  };
  // A return posts the document, ledger change and stock movements together.
  // Online transactions re-read the invoice and stock, preventing repeat or stale approvals.
  const checkReturnReferences=(invoice:Invoice,customer?:Customer)=>{
    const local=latestState.current;
    if(hasIncomingInvoiceReference(invoice.id,local.invoices,customer||local.customers.find(c=>c.id===invoice.customerId)))throw Error("هذه الفاتورة مدرجة في كشف حساب آخر؛ يجب تسوية المرجع المرتبط قبل اعتماد المرتجع لمنع اختلاف الأرصدة.");
  };
  const embeddedInvoiceFrom=(customer:Customer|undefined,id:string):Invoice=>{
    const key=parseEmbeddedReturnKey(id);
    if(!key||!customer||customer.id!==key.customerId)throw Error("فاتورة الدفتر غير موجودة.");
    const sheet=getCustomerAccountingSheets(customer).find(s=>s.id===key.sheetId);
    if(!sheet)throw Error("فاتورة الدفتر غير موجودة.");
    return embeddedReturnInvoice(customer,sheet);
  };
  const checkEmbeddedReferences=(invoice:Invoice,customer:Customer)=>{
    if(invoice.embeddedReturnBlocked)throw Error(invoice.embeddedReturnBlocked);
    if(invoice.embeddedSheetId&&hasIncomingInvoiceReference(invoice.embeddedSheetId,latestState.current.invoices,customer))throw Error("هذه الفاتورة مدرجة في كشف آخر؛ راجع تسوية المرجع أولاً.");
  };
  const commitSalesReturn = async (invoiceId: string, request: SalesReturnRequest): Promise<SalesReturnRecord> => {
    const uid = currentUser?.uid;
    const embedded=parseEmbeddedReturnKey(invoiceId);
    if(embedded){
      if(uid){
        const ref=doc(db,"users",uid,"customers",embedded.customerId);
        return runTransaction(db,async tx=>{
          const snap=await tx.get(ref);if(!snap.exists())throw Error("العميل غير موجود.");
          const customer={...snap.data(),id:embedded.customerId} as Customer,invoice=embeddedInvoiceFrom(customer,invoiceId);
          const ids=[...new Set(request.lines.filter(l=>l.disposition==="restock"||l.disposition==="damaged").map(l=>invoice.items.find(i=>i.id===l.lineId)?.productId).filter((id):id is string=>!!id))];
          const snapshots=await Promise.all(ids.map(id=>tx.get(doc(db,"users",uid,"products",id))));
          const products=snapshots.filter(s=>s.exists()).map(s=>({...s.data(),id:s.id} as Product));
          const result=applySalesReturn(invoice,products,request);
          if(!result.duplicate){
            checkEmbeddedReferences(invoice,customer);
            const next=writeEmbeddedReturnInvoice(customer,result.invoice);
            tx.update(ref,cleanForFirestore({accountingSheets:next.accountingSheets,accountingSheetRows:next.accountingSheetRows}));
            for(const p of result.products)tx.update(doc(db,"users",uid,"products",p.id),cleanForFirestore({quantity:p.quantity,stockMovements:p.stockMovements}));
          }
          return result.record;
        });
      }
      const state=latestState.current,customer=state.customers.find(c=>c.id===embedded.customerId);
      if(!customer)throw Error("العميل غير موجود.");
      const invoice=embeddedInvoiceFrom(customer,invoiceId),result=applySalesReturn(invoice,state.products,request);
      if(result.duplicate)return result.record;
      checkEmbeddedReferences(invoice,customer);
      const saved=writeEmbeddedReturnInvoice(customer,result.invoice),nextCustomers=state.customers.map(c=>c.id===saved.id?saved:c);
      const byId=new Map(result.products.map(p=>[p.id,p])),nextProducts=state.products.map(p=>byId.get(p.id)||p);
      commitGuestAccountingMutation(localStorage,{customers:[saved],products:result.products},{customers:nextCustomers,...(byId.size?{products:nextProducts}:{})});
      state.customers=nextCustomers;state.products=nextProducts;setCustomers(nextCustomers);setProducts(nextProducts);
      return result.record;
    }
    if (uid) {
      const ref = doc(db, "users", uid, "invoices", invoiceId);
      const result = await runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw Error("الفاتورة غير موجودة.");
        const invoice = nativeReturnInvoice({ ...snap.data(), id: invoiceId } as Invoice);
        const ids = [...new Set(request.lines.filter(l=>l.disposition!=="credit-only").map(l=>invoice.items.find(i=>i.id===l.lineId)?.productId).filter((id):id is string=>!!id))];
        const snapshots = await Promise.all(ids.map(id=>tx.get(doc(db,"users",uid,"products",id))));
        const products = snapshots.filter(s=>s.exists()).map(s=>({...s.data(),id:s.id} as Product));
        const result = applySalesReturn(invoice,products,request);
        if(!result.duplicate&&request.posStamp?.session){const session=await tx.get(doc(db,"users",uid,"settings","pos-"+request.posStamp.session));validateReturnSession(request.posStamp,session.exists()?session.data().record as Session:undefined);}
        if(!result.duplicate){
          const customerSnap=await tx.get(doc(db,"users",uid,"customers",invoice.customerId));
          const customer=customerSnap.exists()?customerSnap.data() as Customer:undefined;
          checkReturnReferences(invoice,customer);
          if(result.record.creditAmount>0&&(!customer||customer.posWalkIn))throw Error("لا يمكن حفظ رصيد دائن لزبون عابر دون حساب مستقل.");
        }
        if(!result.duplicate){
          tx.update(ref, cleanForFirestore({items:result.invoice.items,grandTotal:result.invoice.grandTotal,
            paidAmount:result.invoice.paidAmount,remainingAmount:result.invoice.remainingAmount,
            salesReturnBase:result.invoice.salesReturnBase,salesReturns:result.invoice.salesReturns,...(result.invoice.invoiceExtras?{invoiceExtras:result.invoice.invoiceExtras}:{}),...(result.invoice.salesReturnProjectionStart!==undefined?{salesReturnProjectionStart:result.invoice.salesReturnProjectionStart}:{}),...(result.invoice.posAdjustments?{posAdjustments:result.invoice.posAdjustments}:{}),...(result.invoice.installments?{installments:result.invoice.installments}:{})}));
          for(const product of result.products)tx.update(doc(db,"users",uid,"products",product.id),cleanForFirestore({
            quantity:product.quantity,stockMovements:product.stockMovements}));
        }
        return result;
      });
      // Firestore listeners refresh user-scoped data; do not write a stale cached invoice here.
      return result.record;
    }
    const state=latestState.current;
    const rawInvoice=state.invoices.find(i=>i.id===invoiceId),invoice=rawInvoice?nativeReturnInvoice(rawInvoice):undefined;
    if(!invoice)throw Error("الفاتورة غير موجودة.");
    const result=applySalesReturn(invoice,state.products,request);
    if(result.duplicate)return result.record;
    localReturnSession(request.posStamp);
    checkReturnReferences(invoice);
    if(result.record.creditAmount>0){
      const customer=state.customers.find(c=>c.id===invoice.customerId);
      if(!customer||customer.posWalkIn)throw Error("لا يمكن حفظ رصيد دائن لزبون عابر دون حساب مستقل.");
    }
    const nextInvoices=state.invoices.map(i=>i.id===invoiceId?result.invoice:i);
    const byId=new Map(result.products.map(p=>[p.id,p]));
    const nextProducts=state.products.map(p=>byId.get(p.id)||p);
    commitGuestReturn(localStorage,{invoice:result.invoice,products:result.products},nextInvoices,nextProducts);
    state.invoices=nextInvoices;state.products=nextProducts;
    setInvoices(nextInvoices);setProducts(nextProducts);
    return result.record;
  };

  const commitInvoiceDeletion=async(invoiceId:string,request:InvoiceDeletionRequest):Promise<InvoiceDeletionProof>=>{
    const uid=currentUser?.uid,key=parseEmbeddedReturnKey(invoiceId);
    const state=latestState.current;
    const validateLinkedPayments=()=>{if(!key&&payments.some(p=>p.invoiceId===invoiceId&&!p.isDeleted&&p.amount>0))throw Error("يوجد سند قبض مستقل مرتبط؛ سوّه قبل الحذف.");};
    validateLinkedPayments();
    if(uid&&!key){
      const linked=await getDocs(query(collection(db,"users",uid,"payments"),where("invoiceId","==",invoiceId)));
      if(linked.docs.some(d=>!d.data().isDeleted&&Number(d.data().amount)>0))throw Error("يوجد سند قبض مستقل مرتبط؛ سوّه قبل الحذف.");
    }
    if(uid){
      const committed=await runTransaction(db,async tx=>{
        const ref=key?doc(db,"users",uid,"customers",key.customerId):doc(db,"users",uid,"invoices",invoiceId);
        const snap=await tx.get(ref);if(!snap.exists())throw Error("الفاتورة غير موجودة.");
        const raw=key?undefined:{...snap.data(),id:invoiceId} as Invoice;
        const ownerRef=key?ref:doc(db,"users",uid,"customers",raw!.customerId);
        const ownerSnap=key?snap:await tx.get(ownerRef);
        if(!ownerSnap.exists())throw Error("العميل غير موجود.");
        const owner={...ownerSnap.data(),id:ownerSnap.id} as Customer;
        const previous=key?owner.deletedAccountingSheets?.find(x=>x.sheet.id===key.sheetId)?.proof:raw?.deletionProof;
        if(previous?.id===request.id){if(previous.reason!==request.reason.trim())throw Error("رقم الحذف مستخدم.");return {proof:previous,duplicate:true as const};}
        const invoice=key?embeddedInvoiceFrom(owner,invoiceId):nativeReturnInvoice(raw!);
        const ps=await Promise.all(deletionProductIds(invoice).map(id=>tx.get(doc(db,"users",uid,"products",id))));
        const result=prepareInvoiceDeletion(invoice,owner,ps.filter(p=>p.exists()).map(p=>({...p.data(),id:p.id} as Product)),request,state.invoices);
        if(key)tx.update(ownerRef,cleanForFirestore({accountingSheets:result.customer.accountingSheets,accountingSheetRows:result.customer.accountingSheetRows,activeAccountingSheetId:result.customer.activeAccountingSheetId,deletedAccountingSheets:result.customer.deletedAccountingSheets}));
        else tx.update(ref,cleanForFirestore({isDeleted:true,deletedAt:request.at,deletionProof:result.proof}));
        for(const p of result.products)tx.update(doc(db,"users",uid,"products",p.id),cleanForFirestore({quantity:p.quantity,stockMovements:p.stockMovements}));
        return {...result,duplicate:false as const};
      });
      if("customer" in committed&&activeUserIdRef.current===uid){
        const fresh=latestState.current;
        if(key){fresh.customers=fresh.customers.map(c=>c.id===committed.customer.id?committed.customer:c);setCustomers(fresh.customers);saveScopedStorage("customers",fresh.customers);}
        else{fresh.invoices=fresh.invoices.map(i=>i.id===invoiceId?committed.invoice:i);setInvoices(fresh.invoices);saveScopedStorage("invoices",fresh.invoices);}
        fresh.products=fresh.products.map(p=>committed.products.find(x=>x.id===p.id)||p);setProducts(fresh.products);saveScopedStorage("products",fresh.products);
      }
      return committed.proof;
    }
    const raw=key?undefined:state.invoices.find(i=>i.id===invoiceId);
    const customer=state.customers.find(c=>c.id===(key?.customerId||raw?.customerId));
    if(!customer)throw Error("العميل غير موجود.");
    const previous=key?customer.deletedAccountingSheets?.find(x=>x.sheet.id===key.sheetId)?.proof:raw?.deletionProof;
    if(previous?.id===request.id){if(previous.reason!==request.reason.trim())throw Error("رقم الحذف مستخدم.");return previous;}
    const invoice=key?embeddedInvoiceFrom(customer,invoiceId):raw?nativeReturnInvoice(raw):undefined;
    if(!invoice)throw Error("الفاتورة غير موجودة.");
    const result=prepareInvoiceDeletion(invoice,customer,state.products,request,state.invoices);
    const nextCustomers=state.customers.map(c=>c.id===customer.id?result.customer:c),nextInvoices=state.invoices.map(i=>i.id===invoiceId?result.invoice:i),nextProducts=state.products.map(p=>result.products.find(x=>x.id===p.id)||p);
    commitGuestAccountingMutation(localStorage,{...(key?{customers:[result.customer]}:{invoices:[result.invoice]}),products:result.products},{...(key?{customers:nextCustomers}:{invoices:nextInvoices}),products:nextProducts});
    state.customers=nextCustomers;state.invoices=nextInvoices;state.products=nextProducts;setCustomers(nextCustomers);setInvoices(nextInvoices);setProducts(nextProducts);
    return result.proof;
  };

  const commitInvoiceMovements=async(invoiceId:string,request:MovementRequest):Promise<MovementBatch>=>{
    const uid=currentUser?.uid,key=parseEmbeddedReturnKey(invoiceId);
    if(uid)return runTransaction(db,async tx=>{
      const ref=key?doc(db,"users",uid,"customers",key.customerId):doc(db,"users",uid,"invoices",invoiceId);
      const snap=await tx.get(ref);if(!snap.exists())throw Error("الفاتورة غير موجودة.");
      const customer=key?{...snap.data(),id:key.customerId} as Customer:undefined;
      const invoice=key?embeddedInvoiceFrom(customer,invoiceId):nativeReturnInvoice({...snap.data(),id:invoiceId} as Invoice);
      const owner=customer||await tx.get(doc(db,"users",uid,"customers",invoice.customerId)).then(s=>s.exists()?{...s.data(),id:s.id} as Customer:undefined);
      if(!owner||owner.isDeleted||owner.posWalkIn)throw Error("يلزم حساب عميل صالح.");
      const ids=request.cancelIds?cancellationProductIds(invoice,request.cancelIds):[...new Set([...request.steps.flatMap(st=>"productId" in st?[st.productId]:[]),...request.steps.flatMap(st=>st.kind==="return"?[invoice.items.find(r=>r.id===st.lineId)?.productId]:[])].filter((id):id is string=>!!id))];
      const ps=await Promise.all(ids.map(id=>tx.get(doc(db,"users",uid,"products",id))));
      const result=applyInvoiceMovements(invoice,ps.filter(s=>s.exists()).map(s=>({...s.data(),id:s.id} as Product)),request);
      if(result.duplicate)return result.batch;
      recordEdition(invoice,result.invoice,result.batch,request,settings,currentUser?.displayName||currentUser?.email||uid,(id,json)=>{
        tx.set(doc(db,"users",uid,"invoiceEditions",encodeURIComponent(invoice.id),"copies",encodeURIComponent(id)),{json});
      });
      if(key){checkEmbeddedReferences(invoice,owner);const next=writeEmbeddedReturnInvoice(owner,result.invoice);tx.update(ref,cleanForFirestore({accountingSheets:next.accountingSheets,accountingSheetRows:next.accountingSheetRows}));}
      else{checkReturnReferences(invoice,owner);const n=result.invoice;tx.update(ref,cleanForFirestore({items:n.items,grandTotal:n.grandTotal,paidAmount:n.paidAmount,remainingAmount:n.remainingAmount,invoiceMovements:n.invoiceMovements,salesReturns:n.salesReturns||[],salesReturnBase:n.salesReturnBase,...(n.invoiceExtras?{invoiceExtras:n.invoiceExtras}:{}),...(n.installments?{installments:n.installments}:{}),...(n.salesReturnProjectionStart!==undefined?{salesReturnProjectionStart:n.salesReturnProjectionStart}:{})}));}
      for(const p of result.products)tx.update(doc(db,"users",uid,"products",p.id),cleanForFirestore({quantity:p.quantity,stockMovements:p.stockMovements}));
      return result.batch;
    });
    const state=latestState.current,raw=state.invoices.find(i=>i.id===invoiceId),customer=state.customers.find(c=>c.id===(key?.customerId||raw?.customerId));
    if(!customer||customer.isDeleted||customer.posWalkIn)throw Error("يلزم حساب عميل صالح.");
    const invoice=key?embeddedInvoiceFrom(customer,invoiceId):raw?nativeReturnInvoice(raw):undefined;
    if(!invoice)throw Error("الفاتورة غير موجودة.");
    const result=applyInvoiceMovements(invoice,state.products,request);
    if(result.duplicate)return result.batch;
    recordEdition(invoice,result.invoice,result.batch,request,settings,"محلي");
    const byId=new Map(result.products.map(p=>[p.id,p])),nextProducts=state.products.map(p=>byId.get(p.id)||p);
    if(key){checkEmbeddedReferences(invoice,customer);const saved=writeEmbeddedReturnInvoice(customer,result.invoice),nextCustomers=state.customers.map(c=>c.id===saved.id?saved:c);
      commitGuestAccountingMutation(localStorage,{customers:[saved],products:result.products},{customers:nextCustomers,...(byId.size?{products:nextProducts}:{})});
      state.customers=nextCustomers;setCustomers(nextCustomers);
    }else{checkReturnReferences(invoice,customer);const nextInvoices=state.invoices.map(i=>i.id===invoiceId?result.invoice:i);
      commitGuestAccountingMutation(localStorage,{invoices:[result.invoice],products:result.products},{invoices:nextInvoices,...(byId.size?{products:nextProducts}:{})});
      state.invoices=nextInvoices;setInvoices(nextInvoices);
    }
    state.products=nextProducts;setProducts(nextProducts);return result.batch;
  };

  const commitReturnCredit = async (sourceId:string,request:ReturnCreditRequest)=>{
    const uid=currentUser?.uid;
    const sourceKey=parseEmbeddedReturnKey(sourceId),targetKey=request.targetInvoiceId?parseEmbeddedReturnKey(request.targetInvoiceId):undefined;
    if(sourceKey||targetKey){
      const customerId=(sourceKey||targetKey)!.customerId;
      if(sourceKey&&targetKey&&sourceKey.customerId!==targetKey.customerId)throw Error("الرصيد يخص عميلاً آخر.");
      if(uid){
        return runTransaction(db,async tx=>{
          const customerRef=doc(db,"users",uid,"customers",customerId),customerSnap=await tx.get(customerRef);
          if(!customerSnap.exists())throw Error("العميل غير موجود.");
          const customer={...customerSnap.data(),id:customerId} as Customer;
          const sourceRef=sourceKey?undefined:doc(db,"users",uid,"invoices",sourceId);
          const targetRef=(!targetKey&&request.kind==="apply"&&request.targetInvoiceId)?doc(db,"users",uid,"invoices",request.targetInvoiceId):undefined;
          const sourceSnap=sourceRef?await tx.get(sourceRef):undefined,targetSnap=targetRef?await tx.get(targetRef):undefined;
          const source=sourceKey?embeddedInvoiceFrom(customer,sourceId):sourceSnap?.exists()?nativeReturnInvoice({...sourceSnap.data(),id:sourceId} as Invoice):undefined;
          const target=targetKey?embeddedInvoiceFrom(customer,request.targetInvoiceId!):targetSnap?.exists()?nativeReturnInvoice({...targetSnap.data(),id:targetSnap.id} as Invoice):undefined;
          if(!source)throw Error("الفاتورة الأصلية غير موجودة.");
          const result=settleReturnCredit(source,target,request);
          if(result.duplicate)return result.settlement;
          if(request.posStamp?.session){const session=await tx.get(doc(db,"users",uid,"settings","pos-"+request.posStamp.session));validateReturnSession(request.posStamp,session.exists()?session.data().record as Session:undefined);}
          sourceKey?checkEmbeddedReferences(source,customer):checkReturnReferences(source,customer);
          if(target)targetKey?checkEmbeddedReferences(target,customer):checkReturnReferences(target,customer);
          let saved=customer;
          if(sourceKey)saved=writeEmbeddedReturnInvoice(saved,result.source);
          else if(sourceRef)tx.update(sourceRef,cleanForFirestore({items:result.source.items,paidAmount:result.source.paidAmount,remainingAmount:result.source.remainingAmount,salesReturns:result.source.salesReturns,...(result.source.invoiceExtras?{invoiceExtras:result.source.invoiceExtras}:{}),...(result.source.posAdjustments?{posAdjustments:result.source.posAdjustments}:{})}));
          if(targetKey&&result.target)saved=writeEmbeddedReturnInvoice(saved,result.target);
          else if(targetRef&&result.target)tx.update(targetRef,cleanForFirestore({items:result.target.items,paidAmount:result.target.paidAmount,remainingAmount:result.target.remainingAmount,...(result.target.invoiceExtras?{invoiceExtras:result.target.invoiceExtras}:{}),...(result.target.installments?{installments:result.target.installments}:{})}));
          tx.update(customerRef,cleanForFirestore({accountingSheets:saved.accountingSheets,accountingSheetRows:saved.accountingSheetRows}));
          return result.settlement;
        });
      }
      const state=latestState.current,customer=state.customers.find(c=>c.id===customerId);
      if(!customer)throw Error("العميل غير موجود.");
      const source=sourceKey?embeddedInvoiceFrom(customer,sourceId):state.invoices.filter(i=>i.id===sourceId).map(nativeReturnInvoice)[0];
      const target=targetKey?embeddedInvoiceFrom(customer,request.targetInvoiceId!):state.invoices.filter(i=>i.id===request.targetInvoiceId).map(nativeReturnInvoice)[0];
      if(!source)throw Error("الفاتورة الأصلية غير موجودة.");
      const result=settleReturnCredit(source,target,request);
      if(result.duplicate)return result.settlement;
      localReturnSession(request.posStamp);
      sourceKey?checkEmbeddedReferences(source,customer):checkReturnReferences(source,customer);
      if(target)targetKey?checkEmbeddedReferences(target,customer):checkReturnReferences(target,customer);
      let saved=customer;const changedInvoices:Invoice[]=[];
      if(sourceKey)saved=writeEmbeddedReturnInvoice(saved,result.source);else changedInvoices.push(result.source);
      if(targetKey&&result.target)saved=writeEmbeddedReturnInvoice(saved,result.target);else if(result.target)changedInvoices.push(result.target);
      const nextCustomers=state.customers.map(c=>c.id===saved.id?saved:c),nextInvoices=state.invoices.map(i=>changedInvoices.find(x=>x.id===i.id)||i);
      commitGuestAccountingMutation(localStorage,{customers:[saved],invoices:changedInvoices},{customers:nextCustomers,...(changedInvoices.length?{invoices:nextInvoices}:{})});
      state.customers=nextCustomers;state.invoices=nextInvoices;setCustomers(nextCustomers);setInvoices(nextInvoices);return result.settlement;
    }
    if(uid){
      return runTransaction(db,async tx=>{
        const ref=doc(db,"users",uid,"invoices",sourceId),snap=await tx.get(ref);
        if(!snap.exists())throw Error("الفاتورة الأصلية غير موجودة.");
        const targetRef=request.kind==="apply"&&request.targetInvoiceId?doc(db,"users",uid,"invoices",request.targetInvoiceId):undefined;
        const targetSnap=targetRef?await tx.get(targetRef):undefined;
        const target=targetSnap?.exists()?nativeReturnInvoice({...targetSnap.data(),id:targetSnap.id} as Invoice):undefined;
        const result=settleReturnCredit(nativeReturnInvoice({...snap.data(),id:sourceId} as Invoice),target,request);
        if(!result.duplicate&&request.posStamp?.session){const session=await tx.get(doc(db,"users",uid,"settings","pos-"+request.posStamp.session));validateReturnSession(request.posStamp,session.exists()?session.data().record as Session:undefined);}
        if(!result.duplicate){
          const customerSnap=await tx.get(doc(db,"users",uid,"customers",result.source.customerId));
          const customer=customerSnap.exists()?customerSnap.data() as Customer:undefined;
          checkReturnReferences(result.source,customer);if(result.target)checkReturnReferences(result.target,customer);
          tx.update(ref,cleanForFirestore({items:result.source.items,paidAmount:result.source.paidAmount,remainingAmount:result.source.remainingAmount,salesReturns:result.source.salesReturns,...(result.source.invoiceExtras?{invoiceExtras:result.source.invoiceExtras}:{}),...(result.source.posAdjustments?{posAdjustments:result.source.posAdjustments}:{})}));
          if(targetRef&&result.target)tx.update(targetRef,cleanForFirestore({items:result.target.items,paidAmount:result.target.paidAmount,remainingAmount:result.target.remainingAmount,...(result.target.invoiceExtras?{invoiceExtras:result.target.invoiceExtras}:{}),...(result.target.installments?{installments:result.target.installments}:{})}));
        }
        return result.settlement;
      });
    }
    const state=latestState.current,source=state.invoices.filter(i=>i.id===sourceId).map(nativeReturnInvoice)[0];
    if(!source)throw Error("الفاتورة الأصلية غير موجودة.");
    const target=state.invoices.filter(i=>i.id===request.targetInvoiceId).map(nativeReturnInvoice)[0];
    const result=settleReturnCredit(source,target,request);
    if(!result.duplicate){
      localReturnSession(request.posStamp);
      checkReturnReferences(source);if(target)checkReturnReferences(target);
      const next=state.invoices.map(i=>i.id===sourceId?result.source:result.target?.id===i.id?result.target:i);
      localStorage.setItem(getScopedKey("invoices",null),JSON.stringify(next));
      state.invoices=next;setInvoices(next);
    }
    return result.settlement;
  };
  const updateInvoice = async (updated: Invoice) => {
    // The selected ledger can briefly be newer than this render's invoices snapshot.
    // Keep the supplied invoice writable even if it is not present in the captured array.
    // In that rare case, use the supplied items as the baseline so existing stock is not
    // deducted a second time; the invoice itself is still persisted below.
    const oldInvoice = latestState.current.invoices.find((inv) => inv.id === updated.id) || updated;
    if(oldInvoice.isDeleted)throw Error("الفاتورة محذوفة؛ لا يمكن تعديلها.");
    if(accountingIdentity(updated.invoiceMovements||[])!==accountingIdentity(oldInvoice.invoiceMovements||[]))throw Error("تغير سجل حركات الفاتورة، أعد فتحها قبل التعديل.");
    if(oldInvoice.salesReturns?.length){
      const history=(i:Invoice)=>JSON.stringify(i.salesReturns?.map(r=>[r.id,(r.creditSettlements||[]).map(e=>e.id)]));
      if(history(updated)!==history(oldInvoice))throw Error("تغير سجل المرتجعات. أعد فتح الفاتورة قبل الحفظ.");
      const lockedReceipts=new Set(oldInvoice.salesReturns.flatMap(r=>r.protectedReceiptIds||oldInvoice.items.filter(x=>x.isPaymentRow||x.isSeparator).map(x=>x.id)));
      for(const old of (oldInvoice.invoiceExtras?.installmentPayments||[]).filter(r=>lockedReceipts.has(r.id))){
        const next=updated.invoiceExtras?.installmentPayments?.find(p=>p.id===old.id);
        if(!next||next.amount!==old.amount||next.date!==old.date||next.cancelledAt!==old.cancelledAt||next.method!==old.method)throw Error("هذا التسديد مرتبط بمرتجع معتمد.");
      }
      for(const old of oldInvoice.items.filter(r=>lockedReceipts.has(r.id))){
        const replacement=updated.items.find(r=>r.id===old.id);
        if(!replacement||Number(old.isSeparator?old.paidAmount:old.total)!==Number(replacement.isSeparator?replacement.paidAmount:replacement.total)||old.paidDate!==replacement.paidDate)throw Error("هذا التسديد مرتبط بمرتجع معتمد؛ صحح المستند المرتبط بدلاً من حذفه.");
      }
      const goods=(i:Invoice)=>JSON.stringify(i.items.filter(r=>!r.isPaymentRow&&!r.isSeparator&&!r.isRemainingRow).map(r=>[r.id,r.productId,r.quantity,r.total]));
      if(goods(oldInvoice)!==goods(updated))throw Error("لا يمكن تعديل بنود فاتورة لها مرتجعات معتمدة؛ استخدم مستند تسوية مستقل.");
      updated={...updated,salesReturnBase:oldInvoice.salesReturnBase,salesReturns:oldInvoice.salesReturns};
    }

    const managed=(i:Invoice)=>JSON.stringify(i.items.filter(r=>r.salesReturnId||r.returnCreditSettlementId).map(r=>[r.id,r.total,r.quantity,r.paymentMethod]));
    if(managed(oldInvoice)!==managed(updated))throw Error("لا يمكن تغيير تسوية مرتبطة بمرتجع من الفاتورة.");
    // Reconcile only the stock quantity difference. This prevents ordinary invoice edits
    // (including adding items from the cart) from logging every existing item as a new sale.
    const updatedProducts = [...products];
    let productsChanged = false;
    const movementAt = new Date().toISOString();
    const previousQuantities = new Map<string, number>();
    const nextQuantities = new Map<string, number>();
    const collectQuantities = (items: Invoice["items"], target: Map<string, number>) => {
      (items || []).forEach((item) => {
        if (!item.productId || item.isSeparator || item.isPaymentRow || item.isRemainingRow) return;
        const quantity = Math.max(0, Number(item.quantity) || 0);
        target.set(item.productId, (target.get(item.productId) || 0) + quantity);
      });
    };
    collectQuantities(oldInvoice.items || [], previousQuantities);
    collectQuantities(updated.items || [], nextQuantities);

    const changedProductIds = new Set([...previousQuantities.keys(), ...nextQuantities.keys()]);
    changedProductIds.forEach((productId) => {
      const delta = (nextQuantities.get(productId) || 0) - (previousQuantities.get(productId) || 0);
      if (Math.abs(delta) < 0.000001) return;
      const prodIndex = updatedProducts.findIndex((product) => product.id === productId);
      if (prodIndex < 0) return;

      const product = updatedProducts[prodIndex];
      const isAdditionalSale = delta > 0;
      const movement: ProductStockMovement = {
        id: createUniqueRecordId(isAdditionalSale ? "edit-sale" : "edit-return"),
        type: isAdditionalSale ? "sale" : "adjustment",
        quantity: -delta,
        createdAt: movementAt,
        note: isAdditionalSale
          ? "بيع إضافي من القائمة المعدلة رقم " + (updated.invoiceNumber || "")
          : "عكس كمية البيع عند تعديل القائمة رقم " + (updated.invoiceNumber || ""),
        referenceId: updated.id,
        customerName: updated.customerName,
        unitCost: Number(product.purchasePrice) || 0,
      };
      updatedProducts[prodIndex] = {
        ...product,
        quantity: Math.max(0, (Number(product.quantity) || 0) - delta),
        stockMovements: [movement, ...(product.stockMovements || [])].slice(0, 250),
      };
      productsChanged = true;
    });

    if (productsChanged) {
      setProducts(updatedProducts);
      saveScopedStorage("products", updatedProducts);
      if (currentUser) {
        // Stock history is secondary to saving the customer's debt row. Do not block the
        // invoice update on a slow or failed product sync; report sync failures for diagnosis.
        void Promise.all(
          updatedProducts.map((p) =>
            saveToFirestoreDoc("products", p.id, p).catch((error) => {
              console.error("Failed to sync product stock after invoice update:", p.id, error);
            })
          )
        );
      }
    }

    // Optimistically update the ledger immediately; cloud sync must not block the visible row.
    const invWithUser = { ...updated, userId: currentUser?.uid };
    setInvoices((prev) => {
      const exists = prev.some((inv) => inv.id === updated.id);
      const next = exists
        ? prev.map((inv) => (inv.id === updated.id ? invWithUser : inv))
        : [invWithUser, ...prev];
      saveScopedStorage("invoices", next);
      return next;
    });

    // Payment rows remain in the debt ledger; no separate receipt document is synchronized here.

    if (currentUser) {
      // The debt-sheet save must know whether the invoice reached Firestore before it
      // clears its draft or records deferred history/notifications.
      await saveToFirestoreDoc("invoices", updated.id, invWithUser, true);
    }
  };

  const deleteInvoice = async (id: string) => {
    const invoice=latestState.current.invoices.find(i=>i.id===id);
    if(!invoice)throw Error("الفاتورة غير موجودة.");
    const source=nativeReturnInvoice(invoice);
    await commitInvoiceDeletion(id,{id:createUniqueRecordId("invoice-delete"),at:new Date().toISOString(),reason:"حذف الفاتورة من الإدارة",expected:deletionVersion(source)});
  };

  // Payments actions route new entries into the customer's debt ledger.
  const addPayment = (payment: Omit<Payment, "id" | "createdAt">): Payment => {
    const newPayment: Payment = {
      ...payment,
      id: `ledger-payment-${createUniqueRecordId("entry")}`,
      createdAt: new Date().toISOString(),
      userId: currentUser?.uid,
    };
    const customer = customers.find((entry) => entry.id === newPayment.customerId);
    if (!customer) return newPayment;
    const existingPayments = Array.isArray(customer.accountingSheetPayments) ? customer.accountingSheetPayments : [];
    const customerWithPayment: Customer = {
      ...customer,
      accountingSheetPayments: [
        ...existingPayments,
        {
          id: newPayment.id,
          amount: newPayment.amount,
          date: newPayment.date,
          method: newPayment.method,
          notes: newPayment.notes,
        },
      ],
    };
    void updateCustomer(customerWithPayment);

    if (currentUser) {
      const totalsAfterPayment = getCustomerLedgerTotals(customerWithPayment, invoices);
      const currency = settings?.currency || "د.ع";
      const remainingDesc = ` | المبلغ المتبقي: ${formatThousands(totalsAfterPayment.remaining)} ${currency}`;
      dispatchAccountingNotification(currentUser.uid, {
        id: `notif_payment_${newPayment.id}`,
        title: `سند قبض / دفعة مسجلة: ${newPayment.customerName || "العميل"}`,
        body: `تم تسجيل تسديد بقيمة ${formatThousands(Number(newPayment.amount || 0))} ${currency} (${newPayment.method || "حسب سجل الديون"})${newPayment.notes ? ` — ${newPayment.notes}` : ""}${remainingDesc}`,
        category: "payments",
        data: {
          paymentId: newPayment.id,
          customerId: newPayment.customerId,
          customerName: newPayment.customerName,
          amount: newPayment.amount,
          remainingAmount: totalsAfterPayment.remaining,
          method: newPayment.method,
          type: "payment_receipt",
        },
      }).catch((error) => console.warn("Failed to dispatch payment notification:", error));
    }

    return newPayment;
  };

  // Legacy payment documents can be removed from storage, but they never alter ledger balances.
  const deletePayment = async (id: string) => {
    setPayments((prev) => {
      const next = prev.filter((payment) => payment.id !== id);
      saveScopedStorage("payments", next);
      return next;
    });
    if (currentUser) await deleteFromFirestoreDoc("payments", id);
  };

  const updateSettings = async (newSettings: SystemSettings) => {
    const settingsWithUser = { ...normalizeSystemSettings(newSettings), userId: currentUser?.uid };
    setSettings(settingsWithUser);
    saveScopedStorage("settings", settingsWithUser);
    if (currentUser) {
      const path = `users/${currentUser.uid}/settings/general`;
      try {
        await setDoc(doc(db, "users", currentUser.uid, "settings", "general"), cleanForFirestore(settingsWithUser));
      } catch (err) {
        console.warn("Firestore settings save warning at path:", path, err);
      }
    }
  };

  const saveDocumentTemplates = async <K extends keyof DocumentTemplateSettings>(
    kind: K, items: NonNullable<DocumentTemplateSettings[K]>,
  ): Promise<"local" | "synced" | "pending"> => {
    const uid = currentUser?.uid;
    const key = getScopedKey("settings", uid);
    const initialized=kind==="print"?{openAccountInitialized:true}:{};
    const updateLocal = () => {
      if (activeUserIdRef.current !== (uid || null)) return;
      const prev = latestState.current.settings;
      const next = { ...prev, documentTemplates: { ...prev.documentTemplates, ...initialized, [kind]: items } };
      localStorage.setItem(key, JSON.stringify(next));
      latestState.current.settings = next;
      setSettings(next);
    };
    if (!uid) { updateLocal(); return "local"; }
    const patch = { documentTemplates: { ...initialized, [kind]: items } };
    const write = setDoc(doc(db, "users", uid, "settings", "general"), cleanForFirestore(patch), {
      mergeFields: ["documentTemplates." + kind,...(kind==="print"?["documentTemplates.openAccountInitialized"]:[])],
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        write.then(() => "synced" as const),
        new Promise<"pending">((resolve) => { timer = setTimeout(() => resolve("pending"), 1600); }),
      ]);
      updateLocal();
      if (result === "pending") void write.catch(error => console.warn("Template sync failed",error));
      return result;
    } finally { if (timer !== undefined) clearTimeout(timer); }
  };

  const saveBusinessSetup = async (fields: BusinessSetupFields): Promise<BusinessSetupSaveResult> => {
    const uid = currentUser?.uid;
    const previous = latestState.current;
    const currencyLocked = Boolean(previous.invoices.length || previous.payments.length || previous.products.length || previous.suppliers.length);
    const next = { ...prepareBusinessSetupSave(previous.settings, fields, currencyLocked), userId: uid };
    const storageKey = getScopedKey("settings", uid);
    if (!uid) {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSettings(next);
      return "local";
    }

    const patch = pickBusinessSetupFields(next);
    // Limit the cloud write to these fields: do not overwrite unrelated
    // settings changed on another device while the wizard was open.
    const write = setDoc(doc(db, "users", uid, "settings", "general"), cleanForFirestore(patch), {
      mergeFields: Object.keys(patch),
    });
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        write.then(() => "synced" as const),
        new Promise<"pending">((resolve) => { timeout = setTimeout(() => resolve("pending"), 1800); }),
      ]);
      if (activeUserIdRef.current === uid) {
        if (result === "pending") {
          localStorage.setItem(storageKey, JSON.stringify(next));
          setSettings((current) => ({ ...current, ...patch, userId: uid }));
        }
      }
      if (result === "pending") void write.catch((error) => console.warn("Business setup sync failed; local draft retained:", error));
      return result;
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  };

  const importData = (jsonData: string): { success: boolean; counts?: any; error?: string } => {
    try {
      const data = JSON.parse(jsonData);
      const payload = data.data || data;

      if (
        payload &&
        Array.isArray(payload.customers) &&
        Array.isArray(payload.products) &&
        Array.isArray(payload.invoices) &&
        Array.isArray(payload.payments)
      ) {
        const uid = currentUser?.uid;
        const newSettings = { ...normalizeSystemSettings(payload.settings || settings || defaultSettings), userId: uid };
        const newFolders = (Array.isArray(payload.folders) ? payload.folders : folders).map((f: CustomerFolder) => ({ ...f, userId: uid }));
        const newCustomers = payload.customers.map((c: Customer) => ({ ...c, userId: uid }));
        const newSuppliers = (Array.isArray(payload.suppliers) ? payload.suppliers : []).map((s: Supplier) => ({ ...s, userId: uid, transactions: Array.isArray(s.transactions) ? s.transactions : [] }));
        const newProducts = payload.products.map((p: Product) => ({ ...p, userId: uid }));
        const newInvoices = payload.invoices.map((inv: Invoice) => ({ ...inv, userId: uid }));
        const newPayments = payload.payments.map((pay: Payment) => ({ ...pay, userId: uid }));

        setFolders(newFolders);
        setCustomers(newCustomers);
        setSuppliers(newSuppliers);
        setProducts(newProducts);
        setInvoices(newInvoices);
        setPayments(newPayments);
        setSettings(newSettings);

        saveScopedStorage("folders", newFolders);
        saveScopedStorage("customers", newCustomers);
        saveScopedStorage("suppliers", newSuppliers);
        saveScopedStorage("products", newProducts);
        saveScopedStorage("invoices", newInvoices);
        saveScopedStorage("payments", newPayments);
        saveScopedStorage("settings", newSettings);

        if (currentUser) {
          const batch = writeBatch(db);
          const importedSupplierIds = new Set(newSuppliers.map((supplier: Supplier) => supplier.id));
          latestState.current.suppliers.filter((supplier) => !importedSupplierIds.has(supplier.id)).forEach((supplier) => {
            batch.delete(doc(db, "users", currentUser.uid, "suppliers", supplier.id));
          });
          newFolders.forEach((f: CustomerFolder) => {
            const ref = doc(db, "users", currentUser.uid, "folders", f.id);
            batch.set(ref, cleanForFirestore({ ...f, userId: currentUser.uid }));
          });
          newCustomers.forEach((c: Customer) => {
            const ref = doc(db, "users", currentUser.uid, "customers", c.id);
            batch.set(ref, cleanForFirestore({ ...c, userId: currentUser.uid }));
          });
          newSuppliers.forEach((s: Supplier) => {
            const ref = doc(db, "users", currentUser.uid, "suppliers", s.id);
            batch.set(ref, cleanForFirestore({ ...s, userId: currentUser.uid }));
          });
          newProducts.forEach((p: Product) => {
            const ref = doc(db, "users", currentUser.uid, "products", p.id);
            batch.set(ref, cleanForFirestore({ ...p, userId: currentUser.uid }));
          });
          newInvoices.forEach((inv: Invoice) => {
            const ref = doc(db, "users", currentUser.uid, "invoices", inv.id);
            batch.set(ref, cleanForFirestore({ ...inv, userId: currentUser.uid }));
          });
          newPayments.forEach((pay: Payment) => {
            const ref = doc(db, "users", currentUser.uid, "payments", pay.id);
            batch.set(ref, cleanForFirestore({ ...pay, userId: currentUser.uid }));
          });
          const settingsRef = doc(db, "users", currentUser.uid, "settings", "general");
          batch.set(settingsRef, cleanForFirestore({ ...newSettings, userId: currentUser.uid }));

          batch.commit().catch((err) => console.error("Error committing import to Firestore:", err));
        }

        return {
          success: true,
          counts: {
            folders: newFolders.length,
            customers: newCustomers.length,
            suppliers: newSuppliers.length,
            products: newProducts.length,
            invoices: newInvoices.length,
            payments: newPayments.length,
          },
        };
      }
      return {
        success: false,
        error: "بنية ملف النسخة الاحتياطية غير مطابقة. تأكد أن الملف يحتوي على جداول العملاء والفواتير والمنتجات والدفعات.",
      };
    } catch (e: any) {
      return { success: false, error: "الملف ليس بصيغة JSON صالحة أو تالف: " + (e?.message || "") };
    }
  };

  const resetToDefault = async () => {
    const uid = currentUser?.uid;
    const taggedFolders = sampleCustomerFolders.map((f) => ({ ...f, userId: uid }));
    const taggedCustomers = sampleCustomers.map((c) => ({ ...c, userId: uid }));
    const taggedSuppliers: Supplier[] = [];
    const taggedProducts = sampleProducts.map((p) => ({ ...p, userId: uid }));
    const taggedInvoices = sampleInvoices.map((inv) => ({ ...inv, userId: uid }));
    const taggedPayments = samplePayments.map((p) => ({ ...p, userId: uid }));
    const taggedSettings = { ...defaultSettings, userId: uid };

    setFolders(taggedFolders);
    setCustomers(taggedCustomers);
    setSuppliers(taggedSuppliers);
    setProducts(taggedProducts);
    setInvoices(taggedInvoices);
    setPayments(taggedPayments);
    setSettings(taggedSettings);

    saveScopedStorage("folders", taggedFolders);
    saveScopedStorage("customers", taggedCustomers);
    saveScopedStorage("suppliers", taggedSuppliers);
    saveScopedStorage("products", taggedProducts);
    saveScopedStorage("invoices", taggedInvoices);
    saveScopedStorage("payments", taggedPayments);
    saveScopedStorage("settings", taggedSettings);

    if (currentUser) {
      const batch = writeBatch(db);
      suppliers.forEach((supplier) => batch.delete(doc(db, "users", currentUser.uid, "suppliers", supplier.id)));
      taggedFolders.forEach((f) => {
        batch.set(doc(db, "users", currentUser.uid, "folders", f.id), cleanForFirestore({ ...f, userId: currentUser.uid }));
      });
      taggedCustomers.forEach((c) => {
        batch.set(doc(db, "users", currentUser.uid, "customers", c.id), cleanForFirestore({ ...c, userId: currentUser.uid }));
      });
      taggedSuppliers.forEach((s) => {
        batch.set(doc(db, "users", currentUser.uid, "suppliers", s.id), cleanForFirestore({ ...s, userId: currentUser.uid }));
      });
      taggedProducts.forEach((p) => {
        batch.set(doc(db, "users", currentUser.uid, "products", p.id), cleanForFirestore({ ...p, userId: currentUser.uid }));
      });
      taggedInvoices.forEach((inv) => {
        batch.set(doc(db, "users", currentUser.uid, "invoices", inv.id), cleanForFirestore({ ...inv, userId: currentUser.uid }));
      });
      taggedPayments.forEach((p) => {
        batch.set(doc(db, "users", currentUser.uid, "payments", p.id), cleanForFirestore({ ...p, userId: currentUser.uid }));
      });
      batch.set(doc(db, "users", currentUser.uid, "settings", "general"), cleanForFirestore({ ...taggedSettings, userId: currentUser.uid }));
      try {
        await batch.commit();
      } catch (err) {
        console.warn("Firestore batchImportData commit notice:", err);
      }
    }
  };

  const clearAllData = async () => {
    if (currentUser) {
      for (const f of folders) await deleteFromFirestoreDoc("folders", f.id);
      for (const c of customers) await deleteFromFirestoreDoc("customers", c.id);
      for (const s of suppliers) await deleteFromFirestoreDoc("suppliers", s.id);
      for (const p of products) await deleteFromFirestoreDoc("products", p.id);
      for (const inv of invoices) await deleteFromFirestoreDoc("invoices", inv.id);
      for (const pay of payments) await deleteFromFirestoreDoc("payments", pay.id);
      for (const log of changeLogs) await deleteFromFirestoreDoc("changeLogs", log.id);
    }
    setFolders([]);
    setCustomers([]);
    setSuppliers([]);
    setProducts([]);
    setInvoices([]);
    setPayments([]);
    setChangeLogs([]);

    saveScopedStorage("folders", []);
    saveScopedStorage("customers", []);
    saveScopedStorage("suppliers", []);
    saveScopedStorage("products", []);
    saveScopedStorage("invoices", []);
    saveScopedStorage("payments", []);
    saveScopedStorage("change_logs", []);
  };

  // Change Log actions (سجل التغييرات)
  const addChangeLog = async (
    item: Omit<CustomerChangeLogItem, "id" | "timestamp" | "formattedDateTime"> & {
      id?: string;
      timestamp?: string;
      formattedDateTime?: string;
    }
  ): Promise<CustomerChangeLogItem> => {
    const now = new Date();
    const newLog: CustomerChangeLogItem = {
      id: item.id || `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      userId: currentUser?.uid,
      customerId: item.customerId,
      invoiceId: item.invoiceId,
      actionType: item.actionType,
      details: item.details,
      rawAmount: item.rawAmount,
      itemName: item.itemName,
      timestamp: item.timestamp || now.toISOString(),
      formattedDateTime: item.formattedDateTime || formatChangeLogDateTime(now),
      targetItemId: item.targetItemId,
      location: item.location,
      previousState: item.previousState,
    };

    setChangeLogs((prev) => {
      const next = [newLog, ...prev];
      saveScopedStorage("change_logs", next);
      return next;
    });

    if (currentUser) {
      saveToFirestoreDoc("changeLogs", newLog.id, newLog).catch((e) =>
        console.error("Error persisting change log to Firestore:", e)
      );
    }
    return newLog;
  };

  const deleteChangeLog = async (id: string) => {
    setChangeLogs((prev) => {
      const next = prev.filter((l) => l.id !== id);
      saveScopedStorage("change_logs", next);
      return next;
    });
    if (currentUser) {
      await deleteFromFirestoreDoc("changeLogs", id);
    }
  };

  const clearCustomerChangeLogs = async (customerId: string, invoiceId?: string) => {
    // Keep each history domain independent: an invoice ID targets vertical-ledger logs;
    // no invoice ID targets only accounting-list logs.
    const belongsToScope = (log: CustomerChangeLogItem) =>
      log.customerId === customerId && (invoiceId ? log.invoiceId === invoiceId : !log.invoiceId);
    const toDelete = changeLogs.filter(belongsToScope);
    setChangeLogs((prev) => {
      const next = prev.filter((log) => !belongsToScope(log));
      saveScopedStorage("change_logs", next);
      return next;
    });
    if (currentUser) {
      for (const log of toDelete) {
        deleteFromFirestoreDoc("changeLogs", log.id).catch((e) => console.error(e));
      }
    }
  };

  const revertChangeLogAction = async (logItem: CustomerChangeLogItem) => {
    // Accounting-list logs have no invoiceId; revert them only inside accountingSheetRows.
    if (!logItem.invoiceId) {
      const targetCustomer = customers.find((customer) => customer.id === logItem.customerId);
      if (!targetCustomer) return;
      const rows = [...(targetCustomer.accountingSheetRows || [])];
      const targetIndex = logItem.targetItemId ? rows.findIndex((row) => row.id === logItem.targetItemId) : -1;
      let nextRows = rows;
      if (logItem.actionType === "حذف دين" && logItem.previousState) {
        const restoredRow = { ...(logItem.previousState as Partial<AccountingSheetRow>), id: logItem.targetItemId || logItem.previousState.id || `accounting-row-${Date.now()}` } as AccountingSheetRow;
        nextRows = [...rows];
        const insertAt = Math.max(0, Math.min(nextRows.length, Number(logItem.location || nextRows.length + 1) - 1));
        nextRows.splice(insertAt, 0, restoredRow);
      } else if (logItem.actionType === "إضافة دين" && targetIndex >= 0) {
        nextRows = rows.filter((row) => row.id !== logItem.targetItemId);
      } else if (logItem.actionType === "تعديل دين" && logItem.previousState) {
        const restoredRow = { ...(logItem.previousState as Partial<AccountingSheetRow>), id: logItem.targetItemId || logItem.previousState.id } as AccountingSheetRow;
        if (targetIndex >= 0) nextRows = rows.map((row) => row.id === logItem.targetItemId ? restoredRow : row);
        else {
          nextRows = [...rows];
          const insertAt = Math.max(0, Math.min(nextRows.length, Number(logItem.location || nextRows.length + 1) - 1));
          nextRows.splice(insertAt, 0, restoredRow);
        }
      } else {
        return;
      }
      await Promise.resolve(updateCustomer({ ...targetCustomer, accountingSheetRows: nextRows }));
      await addChangeLog({
        customerId: logItem.customerId,
        actionType: "استرجاع عملية",
        details: `استرجاع القائمة الحسابية: ${logItem.details}`,
        itemName: logItem.itemName,
        rawAmount: logItem.rawAmount,
        targetItemId: logItem.targetItemId,
        previousState: logItem.previousState,
      });
      return;
    }

    const targetInvoice = invoices.find((inv) => inv.id === logItem.invoiceId && inv.customerId === logItem.customerId);
    if (!targetInvoice) return;

    const currentItems = [...(targetInvoice.items || [])];

    if (logItem.actionType === "حذف دين") {
      const restoredRow = {
        id: logItem.targetItemId || `op-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        details: logItem.itemName || logItem.details.split(" — ")[0] || "دين مسترجع",
        quantity: 1,
        unitPrice: logItem.rawAmount || 0,
        total: logItem.rawAmount || 0,
        pageNumber: 1,
        isLoggedDebt: true,
      };
      const updatedItems = [...currentItems, restoredRow];
      const newGrandTotal = updatedItems.reduce(
        (sum, it) => sum + (!it.isSeparator && !it.isPaymentRow ? Number(it.total || 0) : 0),
        0
      );
      const updatedInvoice: Invoice = {
        ...targetInvoice,
        items: updatedItems,
        grandTotal: newGrandTotal,
        remainingAmount: Math.max(0, newGrandTotal - targetInvoice.paidAmount),
      };
      await updateInvoice(updatedInvoice);

      await addChangeLog({
        customerId: logItem.customerId,
        invoiceId: targetInvoice.id,
        actionType: "استرجاع عملية",
        details: `استرجاع دين: ${logItem.details}`,
        rawAmount: logItem.rawAmount,
        itemName: logItem.itemName,
      });
    } else if (logItem.actionType === "إضافة دين") {
      if (logItem.targetItemId) {
        const updatedItems = currentItems.filter((it) => it.id !== logItem.targetItemId);
        const newGrandTotal = updatedItems.reduce(
          (sum, it) => sum + (!it.isSeparator && !it.isPaymentRow ? Number(it.total || 0) : 0),
          0
        );
        const updatedInvoice: Invoice = {
          ...targetInvoice,
          items: updatedItems,
          grandTotal: newGrandTotal,
          remainingAmount: Math.max(0, newGrandTotal - targetInvoice.paidAmount),
        };
        await updateInvoice(updatedInvoice);

        await addChangeLog({
          customerId: logItem.customerId,
          invoiceId: targetInvoice.id,
          actionType: "استرجاع عملية",
          details: `إلغاء إضافة دين: ${logItem.details}`,
          rawAmount: logItem.rawAmount,
          itemName: logItem.itemName,
        });
      }
    } else if (logItem.actionType === "حذف واصل") {
      const restoredSep = {
        id: logItem.targetItemId || `sep-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        details: "واصل مسدد",
        quantity: 1,
        unitPrice: 0,
        total: 0,
        isSeparator: true,
        paidAmount: logItem.rawAmount || 0,
        pageNumber: 1,
        isLoggedPaid: true,
      };
      const updatedItems = [...currentItems, restoredSep];
      const newPaid = updatedItems.reduce(
        (sum, it) => sum + (it.isSeparator ? Number(it.paidAmount || 0) : 0),
        0
      );
      const updatedInvoice: Invoice = {
        ...targetInvoice,
        items: updatedItems,
        paidAmount: newPaid,
        remainingAmount: Math.max(0, targetInvoice.grandTotal - newPaid),
      };
      await updateInvoice(updatedInvoice);

      await addChangeLog({
        customerId: logItem.customerId,
        invoiceId: targetInvoice.id,
        actionType: "استرجاع عملية",
        details: `استرجاع واصل: ${logItem.details}`,
        rawAmount: logItem.rawAmount,
      });
    } else if (logItem.actionType === "إضافة واصل") {
      if (logItem.targetItemId) {
        const updatedItems = currentItems.filter((it) => it.id !== logItem.targetItemId);
        const newPaid = updatedItems.reduce(
          (sum, it) => sum + (it.isSeparator ? Number(it.paidAmount || 0) : 0),
          0
        );
        const updatedInvoice: Invoice = {
          ...targetInvoice,
          items: updatedItems,
          paidAmount: newPaid,
          remainingAmount: Math.max(0, targetInvoice.grandTotal - newPaid),
        };
        await updateInvoice(updatedInvoice);

        await addChangeLog({
          customerId: logItem.customerId,
          invoiceId: targetInvoice.id,
          actionType: "استرجاع عملية",
          details: `إلغاء واصل: ${logItem.details}`,
          rawAmount: logItem.rawAmount,
        });
      }
    }
  };

  const createCloudBackup = async (name?: string) => {
    if (!currentUser) return null;
    const backupId = `cloud_backup_${Date.now()}`;
    const timestamp = new Date().toISOString();
    const backupName = name || `نسخة سحابية ${new Date().toLocaleDateString("ar-SA")}`;
    const payload = {
      meta: {
        appName: "نظام ماستر المحاسبي",
        exportDate: timestamp,
        userId: currentUser.uid,
        userEmail: currentUser.email,
      },
      folders: latestState.current.folders,
      customers: latestState.current.customers,
      suppliers: latestState.current.suppliers,
      products: latestState.current.products,
      invoices: latestState.current.invoices,
      payments: latestState.current.payments,
      changeLogs: latestState.current.changeLogs,
      settings: latestState.current.settings,
    };
    const backupDoc: CloudBackupItem = {
      id: backupId,
      userId: currentUser.uid,
      name: backupName,
      createdAt: timestamp,
      stats: `العملاء: ${latestState.current.customers.length} | الفواتير: ${latestState.current.invoices.length} | البضائع: ${latestState.current.products.length}`,
      payloadJson: JSON.stringify(payload),
    };
    await saveToFirestoreDoc("backups", backupId, backupDoc);
    return backupDoc;
  };

  const restoreCloudBackup = async (backupId: string) => {
    if (!currentUser) return { success: false, error: "غير مسجل الدخول" };
    const targetBackup = cloudBackups.find((b) => b.id === backupId);
    if (!targetBackup) return { success: false, error: "النسخة الاحتياطية غير موجودة" };
    return importData(targetBackup.payloadJson);
  };

  const deleteCloudBackup = async (backupId: string) => {
    if (!currentUser) return;
    await deleteFromFirestoreDoc("backups", backupId);
  };

  return {
    folders,
    customers,
    suppliers,
    products,
    invoices,
    payments,
    changeLogs,
    cloudBackups,
    settings: displaySettings,
    loading,
    isCloudSyncing,
    addFolder,
    updateFolder,
    deleteFolder,
    moveToTrashFolder,
    restoreFolder,
    permanentDeleteFolder,
    reorderFolders,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    moveToTrashCustomer,
    restoreCustomer,
    permanentDeleteCustomer,
    batchMoveToTrash,
    batchRestore,
    batchPermanentDelete,
    emptyTrash,
    restoreAllTrash,
    addProduct,
    updateProduct,
    saveProductOperations,
    saveStockCount,
    deleteProduct,
    addSupplier,
    updateSupplier,
    savePurchaseAction,
    savePurchaseRequest,
    deleteSupplier,
    addInvoice,
    updateInvoice,
    commitSalesReturn,
    commitInvoiceMovements,
    commitInvoiceDeletion,
    commitReturnCredit,
    deleteInvoice,
    addPayment,
    deletePayment,
    updateSettings,
    saveDocumentTemplates,
    saveBusinessSetup,
    addChangeLog,
    deleteChangeLog,
    clearCustomerChangeLogs,
    revertChangeLogAction,
    createCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
    importData,
    resetToDefault,
    clearAllData,
  };
}
