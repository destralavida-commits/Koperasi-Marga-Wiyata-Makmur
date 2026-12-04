import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  sendEmailVerification,
} from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, OperationType, handleFirestoreError, testConnection } from '../lib/firebase';
import {
  DEFAULT_COOP_LOGO_URL,
  DEFAULT_UNITS,
  OFFICIAL_APP_TITLE,
  OFFICIAL_COOP_NAME,
} from '../lib/formatters';
import {
  AppSettings,
  AuditLog,
  Category,
  InventoryMovement,
  Item,
  PublicBrandSettings,
  StockAdjustment,
  TransactionDetail,
  UserProfile,
  WarehouseTransaction,
} from '../types/inventory';

const BOOTSTRAPPED_ADMIN_EMAIL = 'destra.lavida@gmail.com';

const DEFAULT_SETTINGS: AppSettings = {
  cooperativeName: OFFICIAL_COOP_NAME,
  address: 'Jl. Raya Koperasi No. 1',
  phone: '',
  logoUrl: DEFAULT_COOP_LOGO_URL,
  logoDataUrl: '',
  appTitle: OFFICIAL_APP_TITLE,
  reportIdentity: `${OFFICIAL_APP_TITLE} — ${OFFICIAL_COOP_NAME}`,
  signerLeftTitle: 'Pengelola Koperasi',
  signerLeftName: '',
  signerRightTitle: 'Petugas Gudang',
  signerRightName: '',
  currencyFormat: 'IDR',
  dateFormat: 'DD MMMM YYYY',
  units: DEFAULT_UNITS,
  lowStockAlertEnabled: true,
  updatedByUid: 'system',
  updatedAt: null,
};

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authLoading: boolean;
  dataLoading: boolean;
  needsVerification: boolean;
  connectionError: string | null;
  publicBrand: PublicBrandSettings;
  settings: AppSettings;
  categories: Category[];
  items: Item[];
  transactions: WarehouseTransaction[];
  transactionDetails: TransactionDetail[];
  movements: InventoryMovement[];
  adjustments: StockAdjustment[];
  users: UserProfile[];
  auditLogs: AuditLog[];
  signInWithGoogle: () => Promise<void>;
  signInWithEmailOrUsername: (identifier: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const [publicBrand, setPublicBrand] = useState<PublicBrandSettings>({
    cooperativeName: OFFICIAL_COOP_NAME,
    appTitle: OFFICIAL_APP_TITLE,
    logoUrl: DEFAULT_COOP_LOGO_URL,
    logoDataUrl: '',
    updatedByUid: 'system',
    updatedAt: null,
  });
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [transactions, setTransactions] = useState<WarehouseTransaction[]>([]);
  const [transactionDetails, setTransactionDetails] = useState<TransactionDetail[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    testConnection().then((res) => {
      if (!res.ok && res.message) setConnectionError(res.message);
    });

    // Public brand listener (for login page official logo)
    const unsubBrand = onSnapshot(
      doc(db, 'settings', 'public_brand'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PublicBrandSettings;
          setPublicBrand({
            ...data,
            cooperativeName: data.cooperativeName || OFFICIAL_COOP_NAME,
            appTitle: data.appTitle || OFFICIAL_APP_TITLE,
            logoUrl: data.logoUrl || (data.logoDataUrl ? '' : DEFAULT_COOP_LOGO_URL),
          });
        }
      },
      () => {
        // Ignore if not yet created
      }
    );

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setAuthLoading(false);
      }
    });

    return () => {
      unsubBrand();
      unsubAuth();
    };
  }, []);

  // Listen to current user profile & auto-create profile on first verified login
  useEffect(() => {
    if (!firebaseUser) return;
    if (!firebaseUser.emailVerified) {
      setProfile(null);
      setAuthLoading(false);
      return;
    }

    setAuthLoading(true);
    const userRef = doc(db, 'users', firebaseUser.uid);
    let creating = false;

    const unsubProfile = onSnapshot(
      userRef,
      async (snap) => {
        if (snap.exists()) {
          setProfile({ ...(snap.data() as UserProfile), id: snap.id });
          setAuthLoading(false);
        } else if (!creating) {
          creating = true;
          const email = (firebaseUser.email || '').toLowerCase();
          const isBootAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL;
          const derivedUsername = email.split('@')[0] || 'pengguna';
          try {
            await setDoc(userRef, {
              uid: firebaseUser.uid,
              email,
              username: derivedUsername.slice(0, 60),
              fullName: (firebaseUser.displayName || derivedUsername).slice(0, 120),
              role: isBootAdmin ? 'ADMIN' : 'PETUGAS',
              isActive: isBootAdmin,
              phone: '',
              position: isBootAdmin ? 'Pengelola Koperasi' : 'Petugas Gudang',
              warehouseId: 'MAIN_GUDANG',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}`);
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
      }
    );

    return () => unsubProfile();
  }, [firebaseUser]);

  // Listen to warehouse operational collections when active verified user is ready
  useEffect(() => {
    const isVerified = Boolean(firebaseUser?.emailVerified);
    const isBootAdmin = (firebaseUser?.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
    const isAuthorized = isVerified && (isBootAdmin || (profile !== null && profile.isActive));

    if (!isAuthorized || !profile) {
      setCategories([]);
      setItems([]);
      setTransactions([]);
      setTransactionDetails([]);
      setMovements([]);
      setAdjustments([]);
      setUsers([]);
      setAuditLogs([]);
      return;
    }

    setDataLoading(true);
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'app'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data() as AppSettings;
            setSettings({
              ...DEFAULT_SETTINGS,
              ...d,
              cooperativeName: d.cooperativeName || OFFICIAL_COOP_NAME,
              appTitle: d.appTitle || OFFICIAL_APP_TITLE,
              logoUrl: d.logoUrl || (d.logoDataUrl ? '' : DEFAULT_COOP_LOGO_URL),
              units: Array.isArray(d.units) && d.units.length > 0 ? d.units : DEFAULT_UNITS,
            });
          } else {
            setSettings(DEFAULT_SETTINGS);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/app')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'categories'), where('warehouseId', '==', 'MAIN_GUDANG')),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...(d.data() as Category), id: d.id }));
          list.sort((a, b) => a.name.localeCompare(b.name));
          setCategories(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'items'), where('warehouseId', '==', 'MAIN_GUDANG')),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
          list.sort((a, b) => a.code.localeCompare(b.code));
          setItems(list);
          setDataLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'items')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), where('warehouseId', '==', 'MAIN_GUDANG'), orderBy('createdAt', 'desc')),
        (snap) => {
          setTransactions(snap.docs.map((d) => ({ ...(d.data() as WarehouseTransaction), id: d.id })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'transaction_details'), where('warehouseId', '==', 'MAIN_GUDANG')),
        (snap) => {
          setTransactionDetails(snap.docs.map((d) => ({ ...(d.data() as TransactionDetail), id: d.id })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'transaction_details')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'inventory_movements'), where('warehouseId', '==', 'MAIN_GUDANG')),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...(d.data() as InventoryMovement), id: d.id }));
          list.sort((a, b) => {
            if (a.movementDate !== b.movementDate) return a.movementDate.localeCompare(b.movementDate);
            return (a.sequence || 0) - (b.sequence || 0);
          });
          setMovements(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'inventory_movements')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'stock_adjustments'), where('warehouseId', '==', 'MAIN_GUDANG'), orderBy('createdAt', 'desc')),
        (snap) => {
          setAdjustments(snap.docs.map((d) => ({ ...(d.data() as StockAdjustment), id: d.id })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'stock_adjustments')
      )
    );

    if (profile.role === 'ADMIN' || isBootAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), where('warehouseId', '==', 'MAIN_GUDANG')),
          (snap) => {
            const list = snap.docs.map((d) => ({ ...(d.data() as UserProfile), id: d.id }));
            list.sort((a, b) => a.fullName.localeCompare(b.fullName));
            setUsers(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'audit_logs'), where('warehouseId', '==', 'MAIN_GUDANG'), orderBy('createdAt', 'desc')),
          (snap) => {
            setAuditLogs(snap.docs.map((d) => ({ ...(d.data() as AuditLog), id: d.id })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, profile]);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  };

  const signInWithEmailOrUsername = async (identifier: string, password: string) => {
    const trimmed = identifier.trim();
    if (!trimmed) throw new Error('Masukkan email atau username Anda.');
    if (!password) throw new Error('Masukkan kata sandi Anda.');
    if (!trimmed.includes('@')) {
      throw new Error('Gunakan alamat email lengkap terdaftar (atau masuk menggunakan Akun Google) untuk autentikasi Firebase.');
    }
    await signInWithEmailAndPassword(auth, trimmed, password);
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshAuthUser = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setFirebaseUser({ ...auth.currentUser } as User);
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const needsVerification = Boolean(firebaseUser && !firebaseUser.emailVerified);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authLoading,
        dataLoading,
        needsVerification,
        connectionError,
        publicBrand,
        settings,
        categories,
        items,
        transactions,
        transactionDetails,
        movements,
        adjustments,
        users,
        auditLogs,
        signInWithGoogle,
        signInWithEmailOrUsername,
        resendVerificationEmail,
        refreshAuthUser,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return ctx;
}
