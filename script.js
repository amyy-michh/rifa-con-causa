
/* =========================
   FIREBASE
========================= */

import { auth, db } from "./firebase-config.js";

import {
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";

import {
    collection,
    doc,
    getDoc,
    getDocs,
    onSnapshot,
    runTransaction,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";

/* =========================
   CONFIGURACIÓN
========================= */

const TOTAL_TICKETS = 60;
const TOTAL_PRIZES = 3;

let selectedTicket = null;
let tickets = {};

let stopListening = null;
let ticketsLoaded = false;
let currentUserId = null;
let saving = false;

/* =========================
   INICIAR SESIÓN
========================= */

async function login() {
    const email = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    if (!email || !password) {
        alert("Ingresa tu correo y contraseña.");
        return;
    }

    try {
        await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
        console.error("Error de acceso:", error);
        alert("No pudimos iniciar sesión. Revisa tus datos.");
    }
}

/* =========================
   DETECTAR SESIÓN
========================= */

onAuthStateChanged(auth, async (user) => {
    if (stopListening) {
        stopListening();
        stopListening = null;
    }

    tickets = {};
    ticketsLoaded = false;
    currentUserId = user ? user.uid : null;

    closeModal();
    closeAdminSeller();

    document.getElementById("loginScreen").style.display = "none";
    document.getElementById("sellerScreen").style.display = "none";
    document.getElementById("adminScreen").style.display = "none";
    document.getElementById("adminSellerMenu").style.display = "none";

    if (!user) {
        document.getElementById("loginScreen").style.display = "flex";
        document.getElementById("username").value = "";
        document.getElementById("password").value = "";
        return;
    }

    try {
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (auth.currentUser?.uid !== user.uid) return;

        if (!userSnapshot.exists()) {
            alert("Tu cuenta todavía no tiene un perfil asignado.");
            await signOut(auth);
            return;
        }

        const profile = userSnapshot.data();

        if (profile.active !== true) {
            alert("Tu cuenta se encuentra desactivada.");
            await signOut(auth);
            return;
        }

        if (profile.role === "admin") {
            document.getElementById("adminScreen").style.display = "block";
            await loadAdminDashboard();
            console.log("Acceso administrativo autorizado");
            return;
        }

        if (profile.role === "admin_seller") {
            document.getElementById("adminScreen").style.display = "block";
            document.getElementById("adminSellerMenu").style.display = "flex";

            document.getElementById("sellerName").textContent =
                profile.name || user.email.split("@")[0];

            createTickets();
            listenToTickets(user);

            await loadAdminDashboard();

            document.getElementById("showAdminPanel")
                .classList.add("active");

            document.getElementById("showMyTickets")
                .classList.remove("active");

            console.log("Perfil combinado autorizado");
            return;
        }

        if (profile.role === "seller") {
            document.getElementById("sellerScreen").style.display = "block";

            document.getElementById("sellerName").textContent =
                profile.name || user.email.split("@")[0];

            createTickets();
            listenToTickets(user);

            console.log("Acceso de vendedor autorizado");
            return;
        }

        alert("Tu cuenta no tiene un rol válido.");
        await signOut(auth);

    } catch (error) {
        console.error("Error al consultar el perfil:", error);

        if (auth.currentUser?.uid === user.uid) {
            alert("No pudimos verificar los permisos de tu cuenta.");
            await signOut(auth);
        }
    }
});

/* =========================
   SINCRONIZAR FIRESTORE
========================= */

function listenToTickets(user) {
    const uid = user.uid;

    const ticketsRef = collection(db, "sellers", uid, "tickets");

    stopListening = onSnapshot(
        ticketsRef,
        (snapshot) => {
            if (currentUserId !== uid) return;

            tickets = {};

            snapshot.forEach((ticketDoc) => {
                tickets[ticketDoc.id] = ticketDoc.data();
            });

            ticketsLoaded = true;
            createTickets();

            console.log("Boletos sincronizados con Firestore");
        },
        (error) => {
            if (currentUserId !== uid) return;

            ticketsLoaded = false;

            console.error("Error al sincronizar boletos:", error);
            alert("No se pudieron cargar los boletos.");
        }
    );
}

/* =========================
   CREAR TALONARIO
========================= */

function createTickets() {
    const grid = document.getElementById("ticketGrid");

    if (!grid) return;

    grid.innerHTML = "";

    for (let number = 1; number <= TOTAL_TICKETS; number++) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = number;
        button.classList.add("ticket");

        const ticket = tickets[number];

        if (!ticket) {
            button.classList.add("available");
        } else if (ticket.status === "pending") {
            button.classList.add("pending");
        } else if (ticket.status === "paid") {
            button.classList.add("paid");
        }

        button.disabled = !ticketsLoaded;
        button.onclick = () => openTicket(number);

        grid.appendChild(button);
    }

    updateSummary();
}

/* =========================
   ABRIR BOLETO
========================= */

function openTicket(number) {
    if (!ticketsLoaded || !auth.currentUser) {
        alert("Espera a que carguen los boletos.");
        return;
    }

    selectedTicket = number;

    document.getElementById("selectedTicket").textContent = number;

    const ticket = tickets[number];

    if (ticket) {
        document.getElementById("buyerName").value = ticket.name || "";
        document.getElementById("buyerPhone").value = ticket.phone || "";
        document.getElementById("ticketStatus").value = ticket.status;

        document.getElementById("releaseButton").style.display = "block";
    } else {
        document.getElementById("buyerName").value = "";
        document.getElementById("buyerPhone").value = "";
        document.getElementById("ticketStatus").value = "pending";

        document.getElementById("releaseButton").style.display = "none";
    }

    document.getElementById("ticketModal").style.display = "flex";
}

/* =========================
   CERRAR MODAL
========================= */

function closeModal() {
    const modal = document.getElementById("ticketModal");

    if (modal) modal.style.display = "none";

    selectedTicket = null;
}

/* =========================
   GUARDAR BOLETO
========================= */

async function saveTicket() {
    if (saving) return;

    const user = auth.currentUser;
    const number = selectedTicket;

    if (!user || !ticketsLoaded || number === null) {
        alert("No se puede guardar en este momento.");
        return;
    }

    const buyerName = document.getElementById("buyerName").value.trim();
    const buyerPhone = document.getElementById("buyerPhone").value.trim();
    const status = document.getElementById("ticketStatus").value;

    if (!buyerName) {
        alert("Escribe el nombre del comprador.");
        return;
    }

    if (!["pending", "paid"].includes(status)) {
        alert("Estado de boleto no válido.");
        return;
    }

    const ticketRef = doc(
        db,
        "sellers",
        user.uid,
        "tickets",
        String(number)
    );

    const originalTicket = tickets[number] || null;

    saving = true;

    try {
        await runTransaction(db, async (transaction) => {
            const currentSnapshot = await transaction.get(ticketRef);

            if (!originalTicket && currentSnapshot.exists()) {
                throw new Error("TICKET_ALREADY_TAKEN");
            }

            if (originalTicket && !currentSnapshot.exists()) {
                throw new Error("TICKET_CHANGED");
            }

            if (originalTicket && currentSnapshot.exists()) {
                const current = currentSnapshot.data();

                if (
                    current.name !== originalTicket.name ||
                    current.phone !== originalTicket.phone ||
                    current.status !== originalTicket.status
                ) {
                    throw new Error("TICKET_CHANGED");
                }
            }

            transaction.set(ticketRef, {
                name: buyerName,
                phone: buyerPhone,
                status: status
            });
        });

        closeModal();

    } catch (error) {
        console.error("Error al guardar:", error);

        if (error.message === "TICKET_ALREADY_TAKEN") {
            alert("Este número ya fue registrado desde otro dispositivo.");
        } else if (error.message === "TICKET_CHANGED") {
            alert("El boleto cambió desde otro dispositivo. Ciérralo y vuelve a abrirlo.");
        } else {
            alert("No se pudo guardar el boleto.");
        }

    } finally {
        saving = false;
    }
}

/* =========================
   LIBERAR BOLETO
========================= */

async function releaseTicket() {
    if (saving) return;

    const user = auth.currentUser;
    const number = selectedTicket;

    if (!user || !ticketsLoaded || number === null) return;

    const confirmation = confirm(
        "¿Seguro que quieres liberar el boleto #" + number + "?"
    );

    if (!confirmation) return;

    saving = true;

    try {
        const ticketRef = doc(
            db,
            "sellers",
            user.uid,
            "tickets",
            String(number)
        );

        await deleteDoc(ticketRef);
        closeModal();

    } catch (error) {
        console.error("Error al liberar:", error);
        alert("No se pudo liberar el boleto.");

    } finally {
        saving = false;
    }
}

/* =========================
   CONTADORES DEL VENDEDOR
========================= */

function updateSummary() {
    let pending = 0;
    let paid = 0;

    Object.values(tickets).forEach((ticket) => {
        if (ticket.status === "pending") pending++;
        if (ticket.status === "paid") paid++;
    });

    document.getElementById("availableCount").textContent =
        TOTAL_TICKETS - pending - paid;

    document.getElementById("pendingCount").textContent = pending;
    document.getElementById("paidCount").textContent = paid;
}

/* =========================
   CERRAR SESIÓN
========================= */

async function logout() {
    try {
        await signOut(auth);
    } catch (error) {
        console.error("Error al cerrar sesión:", error);
        alert("No se pudo cerrar la sesión.");
    }
}

/* =========================
   FUNCIONES PARA HTML
========================= */

window.login = login;
window.logout = logout;
window.openTicket = openTicket;
window.closeModal = closeModal;
window.saveTicket = saveTicket;
window.releaseTicket = releaseTicket;

/* =========================
   PANEL ADMINISTRATIVO
========================= */

async function loadAdminDashboard() {
    const sellersList = document.getElementById("adminSellersList");
    const sellersCount = document.getElementById("adminSellersCount");
    const availableCount = document.getElementById("adminAvailableCount");
    const pendingCount = document.getElementById("adminPendingCount");
    const paidCount = document.getElementById("adminPaidCount");

    sellersList.textContent = "Cargando vendedores y boletos...";
    sellersCount.textContent = "—";
    availableCount.textContent = "—";
    pendingCount.textContent = "—";
    paidCount.textContent = "—";

    try {
        const usersSnapshot = await getDocs(collection(db, "users"));
        const sellers = [];

        usersSnapshot.forEach((userDoc) => {
            const profile = userDoc.data();

            if (
                profile.active === true &&
                ["seller", "admin_seller"].includes(profile.role)
            ) {
                sellers.push({
                    uid: userDoc.id,
                    name: profile.name || "Vendedor sin nombre"
                });
            }
        });

        const results = await Promise.all(
            sellers.map(async (seller) => {
                const ticketsRef = collection(
                    db,
                    "sellers",
                    seller.uid,
                    "tickets"
                );

                const ticketsSnapshot = await getDocs(ticketsRef);

                let pending = 0;
                let paid = 0;

                ticketsSnapshot.forEach((ticketDoc) => {
                    const ticket = ticketDoc.data();

                    if (ticket.status === "pending") pending++;
                    if (ticket.status === "paid") paid++;
                });

                return {
                    ...seller,
                    pending,
                    paid,
                    available: TOTAL_TICKETS - pending - paid
                };
            })
        );

        if (!auth.currentUser) return;

        const totals = results.reduce(
            (total, seller) => {
                total.available += seller.available;
                total.pending += seller.pending;
                total.paid += seller.paid;
                return total;
            },
            { available: 0, pending: 0, paid: 0 }
        );

        sellersCount.textContent = results.length;
        availableCount.textContent = totals.available;
        pendingCount.textContent = totals.pending;
        paidCount.textContent = totals.paid;

        sellersList.innerHTML = "";

        if (results.length === 0) {
            sellersList.textContent = "Todavía no hay vendedores registrados.";
        } else {
            results.forEach((seller) => {
                const card = document.createElement("div");
                card.className = "admin-seller-card";

                const name = document.createElement("strong");
                name.textContent = seller.name;

                const description = document.createElement("p");
                description.textContent =
                    "Disponibles: " + seller.available +
                    " | Pendientes: " + seller.pending +
                    " | Pagados: " + seller.paid;

                card.appendChild(name);
                card.appendChild(description);
                card.setAttribute("role", "button");
                card.setAttribute("tabindex", "0");

                card.addEventListener("click", () => {
                    openAdminSeller(seller);
                });

                card.addEventListener("keydown", (event) => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openAdminSeller(seller);
                    }
                });

                sellersList.appendChild(card);
            });
        }

        prepareRaffle(results);
        await loadRaffleStatus();

        console.log("Estadísticas administrativas cargadas:", totals);

    } catch (error) {
        console.error("Error al cargar el panel administrativo:", error);

        sellersList.textContent = "No se pudieron cargar los datos de la rifa.";
        sellersCount.textContent = "—";
        availableCount.textContent = "—";
        pendingCount.textContent = "—";
        paidCount.textContent = "—";
    }
}

/* =========================
   CONSULTAR TALONARIO DESDE ADMIN
========================= */

let stopAdminTickets = null;

function closeAdminSeller() {
    if (stopAdminTickets) {
        stopAdminTickets();
        stopAdminTickets = null;
    }

    const detail = document.getElementById("adminTicketDetail");
    const info = document.getElementById("adminTicketInfo");

    if (detail) detail.style.display = "none";
    if (info) info.style.display = "none";
}

function openAdminSeller(seller) {
    closeAdminSeller();

    const detail = document.getElementById("adminTicketDetail");
    const grid = document.getElementById("adminTicketGrid");
    const message = document.getElementById("adminTicketMessage");
    const info = document.getElementById("adminTicketInfo");

    detail.style.display = "block";
    document.getElementById("adminSelectedSeller").textContent =
        "Talonario de " + seller.name;

    grid.innerHTML = "";
    info.style.display = "none";
    message.textContent = "Cargando boletos...";

    const sessionUid = auth.currentUser?.uid;

    const ticketsRef = collection(
        db,
        "sellers",
        seller.uid,
        "tickets"
    );

    stopAdminTickets = onSnapshot(
        ticketsRef,
        (snapshot) => {
            if (auth.currentUser?.uid !== sessionUid) return;

            const sellerTickets = {};

            snapshot.forEach((ticketDoc) => {
                sellerTickets[ticketDoc.id] = ticketDoc.data();
            });

            grid.innerHTML = "";

            for (let number = 1; number <= TOTAL_TICKETS; number++) {
                const ticket = sellerTickets[number];

                const button = document.createElement("button");
                button.type = "button";
                button.className = "admin-ticket-number";
                button.textContent = number;

                if (!ticket) {
                    button.classList.add("available");
                } else if (ticket.status === "pending") {
                    button.classList.add("pending");
                } else if (ticket.status === "paid") {
                    button.classList.add("paid");
                }

                button.addEventListener("click", () => {
                    info.style.display = "block";
                    info.replaceChildren();

                    const title = document.createElement("strong");
                    title.textContent = "Boleto #" + number;
                    info.appendChild(title);

                    const details = document.createElement("p");

                    if (!ticket) {
                        details.textContent = "Disponible";
                    } else {
                        const statusText =
                            ticket.status === "paid" ? "Pagado" : "Pendiente";

                        details.textContent =
                            "Comprador: " + (ticket.name || "Sin nombre") +
                            " | Teléfono: " + (ticket.phone || "No registrado") +
                            " | Estado: " + statusText;
                    }

                    info.appendChild(details);
                });

                grid.appendChild(button);
            }

            message.textContent =
                "Selecciona un número para consultar su información.";
        },
        (error) => {
            console.error("Error al consultar talonario:", error);
            message.textContent = "No se pudieron cargar los boletos.";
        }
    );
}

document.getElementById("adminBackButton")
    .addEventListener("click", closeAdminSeller);

/* =========================
   MENÚ ADMINISTRADORA-VENDEDORA
========================= */

function showCombinedAdmin() {
    document.getElementById("sellerScreen").style.display = "none";
    document.getElementById("adminScreen").style.display = "block";

    document.getElementById("showAdminPanel").classList.add("active");
    document.getElementById("showMyTickets").classList.remove("active");
}

function showCombinedTickets() {
    closeAdminSeller();

    document.getElementById("adminScreen").style.display = "none";
    document.getElementById("sellerScreen").style.display = "block";

    document.getElementById("showMyTickets").classList.add("active");
    document.getElementById("showAdminPanel").classList.remove("active");
}

document.getElementById("showAdminPanel")
    .addEventListener("click", showCombinedAdmin);

document.getElementById("showMyTickets")
    .addEventListener("click", showCombinedTickets);

/* =========================
   SORTEO DE TRES PREMIOS
   MODO DE PRUEBA
========================= */

let raffleSellers = [];
let raffleWinners = [];
let selectedRaffleSeller = null;
let raffleBusy = false;
let raffleSessionUid = null;

// Selección aleatoria sin sesgo por módulo.
function randomIndex(length) {
    if (
        !Number.isSafeInteger(length) ||
        length < 1 ||
        length > 4294967296
    ) {
        throw new Error("Cantidad inválida");
    }

    const values = new Uint32Array(1);
    const range = 4294967296;
    const limit = Math.floor(range / length) * length;

    let value;

    do {
        crypto.getRandomValues(values);
        value = values[0];
    } while (value >= limit);

    return value % length;
}

function prepareRaffle(sellers) {
    raffleSellers = sellers;
    selectedRaffleSeller = null;
    raffleBusy = false;
    raffleSessionUid = auth.currentUser?.uid;

    document.getElementById("raffleSellerResult").textContent =
        "Aún no se ha seleccionado un talonario.";

    document.getElementById("raffleTicketResult").textContent =
        "Primero debe seleccionarse un talonario.";

    document.getElementById("drawSellerButton").disabled = true;
    document.getElementById("drawTicketButton").disabled = true;

    document.getElementById("raffleMessage").textContent =
        "Consultando el historial del sorteo...";
}

function alreadyWon(sellerUid, number) {
    return raffleWinners.some((winner) =>
        winner.sellerUid === sellerUid &&
        Number(winner.number) === Number(number)
    );
}

async function getEligibleTickets(sellerUid) {
    const snapshot = await getDocs(
        collection(db, "sellers", sellerUid, "tickets")
    );

    const eligible = [];

    snapshot.forEach((ticketDoc) => {
        const number = Number(ticketDoc.id);

        if (
            Number.isInteger(number) &&
            number >= 1 &&
            number <= TOTAL_TICKETS &&
            ticketDoc.data().status === "paid" &&
            !alreadyWon(sellerUid, number)
        ) {
            eligible.push(number);
        }
    });

    return eligible;
}

/* =========================
   PRIMERA ETAPA: SORTEAR VENDEDOR
========================= */

async function drawRaffleSeller() {
    if (
        raffleBusy ||
        selectedRaffleSeller ||
        raffleWinners.length >= TOTAL_PRIZES ||
        auth.currentUser?.uid !== raffleSessionUid
    ) {
        return;
    }

    raffleBusy = true;

    const button = document.getElementById("drawSellerButton");
    button.disabled = true;

    try {
        const results = await Promise.all(
            raffleSellers.map(async (seller) => ({
                ...seller,
                eligibleTickets: await getEligibleTickets(seller.uid)
            }))
        );

        if (auth.currentUser?.uid !== raffleSessionUid) return;

        const eligibleSellers = results.filter(
            (seller) => seller.eligibleTickets.length > 0
        );

        if (eligibleSellers.length === 0) {
            document.getElementById("raffleMessage").textContent =
                "No quedan boletos pagados elegibles.";
            return;
        }

        selectedRaffleSeller =
            eligibleSellers[randomIndex(eligibleSellers.length)];

        document.getElementById("raffleSellerResult").textContent =
            "🎉 Talonario seleccionado: " + selectedRaffleSeller.name;

        document.getElementById("raffleTicketResult").textContent =
            "Ahora sortea el número ganador.";

        document.getElementById("drawTicketButton").disabled = false;

    } catch (error) {
        console.error("Error al sortear vendedor:", error);
        alert("No se pudo consultar Firebase.");

    } finally {
        raffleBusy = false;

        if (auth.currentUser?.uid === raffleSessionUid) {
            button.disabled =
                selectedRaffleSeller !== null ||
                raffleWinners.length >= TOTAL_PRIZES;
        }
    }
}

/* =========================
   SEGUNDA ETAPA: SORTEAR NÚMERO
========================= */

async function drawRaffleTicket() {
    if (
        raffleBusy ||
        !selectedRaffleSeller ||
        raffleWinners.length >= TOTAL_PRIZES ||
        auth.currentUser?.uid !== raffleSessionUid
    ) {
        return;
    }

    raffleBusy = true;

    const button = document.getElementById("drawTicketButton");
    button.disabled = true;

    try {
        const seller = selectedRaffleSeller;
        const eligibleTickets = await getEligibleTickets(seller.uid);

        if (auth.currentUser?.uid !== raffleSessionUid) return;

        if (eligibleTickets.length === 0) {
            selectedRaffleSeller = null;

            document.getElementById("raffleSellerResult").textContent =
                "El talonario ya no tiene boletos elegibles.";

            document.getElementById("raffleTicketResult").textContent =
                "Vuelve a sortear un talonario.";

            document.getElementById("drawSellerButton").disabled = false;
            return;
        }

        const number = eligibleTickets[randomIndex(eligibleTickets.length)];

        // Guardar el ganador en Firebase.
        const savedWinners = await saveRaffleWinner({
            sellerUid: seller.uid,
            sellerName: seller.name,
            number
        });

        if (auth.currentUser?.uid !== raffleSessionUid) return;

        raffleWinners = savedWinners;

        const savedWinner = raffleWinners[raffleWinners.length - 1];
        const prize = savedWinner.prize;

        document.getElementById("raffleTicketResult").textContent =
            "🏆 Premio " + prize + " | Número ganador: " + number;

        const history = raffleWinners.map((winner) =>
            "Premio " + winner.prize +
            ": " + winner.sellerName +
            " - Boleto #" + winner.number
        );

        document.getElementById("raffleMessage").textContent =
            history.join(" | ") + " | RESULTADOS DE PRUEBA";

        selectedRaffleSeller = null;

        if (raffleWinners.length < TOTAL_PRIZES) {
            document.getElementById("raffleSellerResult").textContent =
                "Listo para sortear el premio " + (raffleWinners.length + 1);

            document.getElementById("drawSellerButton").disabled = false;
        } else {
            document.getElementById("raffleSellerResult").textContent =
                "🎉 ¡Los tres premios fueron sorteados!";

            document.getElementById("drawSellerButton").disabled = true;
        }

    } catch (error) {
        console.error("Error al sortear número:", error);
        alert("No se pudo guardar o consultar el resultado del sorteo.");

    } finally {
        raffleBusy = false;

        if (auth.currentUser?.uid === raffleSessionUid) {
            button.disabled =
                selectedRaffleSeller === null ||
                raffleWinners.length >= TOTAL_PRIZES;
        }
    }
}

/* =========================
   GUARDAR GANADOR EN FIREBASE
   SOLO MODO DE PRUEBA
========================= */

async function saveRaffleWinner(winner) {
    const resultRef = doc(db, "raffleResults", "main");

    return await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(resultRef);

        if (!snapshot.exists()) {
            throw new Error("No existe la configuración del sorteo.");
        }

        const data = snapshot.data();

        if (data.status !== "testing") {
            throw new Error("El sorteo no está en modo de prueba.");
        }

        const currentWinners = Array.isArray(data.winners)
            ? data.winners
            : [];

        if (currentWinners.length >= TOTAL_PRIZES) {
            throw new Error("Los tres premios ya están registrados.");
        }

        const duplicate = currentWinners.some((item) =>
            item.sellerUid === winner.sellerUid &&
            Number(item.number) === Number(winner.number)
        );

        if (duplicate) {
            throw new Error("Ese boleto ya ganó un premio.");
        }

        const savedWinner = {
            prize: currentWinners.length + 1,
            sellerUid: winner.sellerUid,
            sellerName: winner.sellerName,
            number: winner.number,
            createdAt: new Date().toISOString()
        };

        const nextWinners = [...currentWinners, savedWinner];

        transaction.update(resultRef, {
            winners: nextWinners,
            updatedAt: new Date().toISOString()
        });

        return nextWinners;
    });
}

/* =========================
   CARGAR HISTORIAL DEL SORTEO
========================= */

async function loadRaffleStatus() {
    const message = document.getElementById("raffleMessage");
    const sellerButton = document.getElementById("drawSellerButton");
    const ticketButton = document.getElementById("drawTicketButton");

    sellerButton.disabled = true;
    ticketButton.disabled = true;

    try {
        const snapshot = await getDoc(doc(db, "raffleResults", "main"));

        if (!snapshot.exists()) {
            message.textContent =
                "No se encontró la configuración del sorteo.";
            return;
        }

        const data = snapshot.data();

        raffleWinners = Array.isArray(data.winners)
            ? data.winners
            : [];

        selectedRaffleSeller = null;

        const history = raffleWinners.map((winner) =>
            "Premio " + winner.prize +
            ": " + winner.sellerName +
            " - Boleto #" + winner.number
        );

        if (data.status !== "testing") {
            message.textContent =
                "El sorteo no está disponible para pruebas.";
        } else if (raffleWinners.length === 0) {
            message.textContent =
                "Firebase conectado. Modo de prueba: 3 premios.";
        } else {
            message.textContent =
                "Historial guardado en Firebase: " + history.join(" | ");
        }

        if (raffleWinners.length >= TOTAL_PRIZES) {
            document.getElementById("raffleSellerResult").textContent =
                "¡Los tres premios ya están registrados!";

            document.getElementById("raffleTicketResult").textContent =
                "Los resultados se recuperaron de Firebase.";
        } else {
            document.getElementById("raffleSellerResult").textContent =
                "Listo para sortear el premio " + (raffleWinners.length + 1);

            document.getElementById("raffleTicketResult").textContent =
                raffleWinners.length > 0
                    ? "Último ganador recuperado del historial."
                    : "Primero debe seleccionarse un talonario.";
        }

        sellerButton.disabled =
            data.status !== "testing" ||
            raffleWinners.length >= TOTAL_PRIZES ||
            !raffleSellers.some((seller) => seller.paid > 0);

    } catch (error) {
        console.error("Error al cargar el historial:", error);

        message.textContent =
            "No se pudo cargar el historial del sorteo.";

        sellerButton.disabled = true;

    } finally {
        ticketButton.disabled = true;
    }
}

/* =========================
   CONECTAR BOTONES DEL SORTEO
========================= */

document.getElementById("drawSellerButton")
    .addEventListener("click", drawRaffleSeller);

document.getElementById("drawTicketButton")
    .addEventListener("click", drawRaffleTicket);
