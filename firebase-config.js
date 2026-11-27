// Importar Firebase
import { initializeApp } from
"https://www.gstatic.com/firebasejs/12.4.0/firebase-app.js";

import { getAuth } from
"https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";

import { getFirestore } from
"https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";

// Configuración de nuestro proyecto Firebase

const firebaseConfig = {
    apiKey: "AIzaSyDCL4ZTDuy3g-DNfOpggaOEX0bpi46rObY",
    authDomain: "rifa-con-causa-55888.firebaseapp.com",
    projectId: "rifa-con-causa-55888",
    storageBucket: "rifa-con-causa-55888.firebasestorage.app",
    messagingSenderId: "1058444863324",
    appId: "1:1058444863324:web:87aed9f48ac0f28bd6c"
};

// Iniciar Firebase
const app = initializeApp(firebaseConfig);

// Iniciar autenticación
const auth = getAuth(app);

// Iniciar base de datos
const db = getFirestore(app);


// Exportar herramientas
export { auth, db };

export { firebaseConfig };

