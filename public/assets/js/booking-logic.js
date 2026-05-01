const API_URL = "https://script.google.com/macros/s/AKfycbx1L8U3ScjFRWJytJEGbjXDMnmiEdfgPuOG8x5JsBPAd9lpxKjkec5LaDJWC-631bqG/exec";

let allServices = [];
let allStaff = [];
let cart = [];
let selectedStaff = "Any Staff";
let selectedDate = null;
let selectedTime = null;
let currentStep = 1;

// === 1. INITIALIZE ===
async function init() {
    try {
        const res = await fetch(API_URL);
        const data = await res.json();
        allServices = data.services;
        allStaff = data.staff; // Now includes Avatar_URL and Expertise from Sheet

        renderCategories();
        renderServices("Nails"); // Start with Nails
        generateCalendar();

        setTimeout(() => {
            document.getElementById('loader-wrapper').classList.add('loader-hidden');
        }, 1000);
    } catch (e) {
        console.error("Error loading data:", e);
        document.getElementById('loader-wrapper').classList.add('loader-hidden');
    }
}

// === 2. SERVICE LOGIC ===
function renderCategories() {
    const cats = [...new Set(allServices.map(s => s.category))];
    const nav = document.getElementById('catNav');
    nav.innerHTML = cats.map(c => `
        <button class="cat-pill ${c === 'Nails' ? 'active' : ''}" onclick="filterCat('${c}', this)">${c}</button>
    `).join('');
}

function filterCat(cat, btn) {
    document.querySelectorAll('.cat-pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderServices(cat);
}

function renderServices(cat) {
    const list = document.getElementById('services-list');
    const filtered = allServices.filter(s => s.category === cat);

    list.innerHTML = filtered.map(s => {
        const isAdded = cart.find(i => i.name === s.name);
        const encName = encodeURIComponent(s.name);

        return `
        <div class="service-item ${isAdded ? 'added' : ''}" 
             onclick="toggleService('${encName}', ${s.price}, ${s.duration})">
            <div style="flex:1">
                <div class="fw-bold fs-5">${s.name}</div>
                <div class="small text-muted mb-2">${s.description || ''}</div>
                <div class="small fw-bold">CA$${parseFloat(s.price).toFixed(2)} • ${formatTime(s.duration)}</div>
            </div>
            <div class="status-icon">
                ${isAdded ? '<i class="bi bi-check-circle-fill text-success fs-3"></i>' : '<i class="bi bi-plus-circle fs-3 text-muted"></i>'}
            </div>
        </div>`;
    }).join('');
}

function toggleService(encName, price, duration) {
    const name = decodeURIComponent(encName);
    const index = cart.findIndex(i => i.name === name);
    index > -1 ? cart.splice(index, 1) : cart.push({ name, price, duration });

    updateCart();
    const activeCat = document.querySelector('.cat-pill.active').innerText;
    renderServices(activeCat);
}
function toggleMobileSummary() {
    const overlay = document.getElementById('mobileSummaryOverlay');
    overlay.classList.toggle('open');

    // Lock body scroll when summary is open
    if (overlay.classList.contains('open')) {
        document.body.style.overflow = 'hidden';
    } else {
        document.body.style.overflow = '';
    }
}
function updateCart() {
    const subtotal = cart.reduce((acc, curr) => acc + parseFloat(curr.price), 0);
    const tax = subtotal * 0.13;
    const total = subtotal + tax;
    const time = cart.reduce((acc, curr) => acc + parseInt(curr.duration), 0);

    const totalStr = `CA$${total.toFixed(2)}`;
    const timeStr = `Duration: ${formatTime(time)}`;

    // 1. Update Desktop Summary
    const desktopTotal = document.getElementById('cart-total');
    const desktopTime = document.getElementById('cart-time');
    const desktopSubtotal = document.getElementById('cart-subtotal');
    const desktopTax = document.getElementById('cart-tax');

    if (desktopTotal) desktopTotal.innerText = totalStr;
    if (desktopTime) desktopTime.innerText = timeStr;
    if (desktopSubtotal) desktopSubtotal.innerText = `CA$${subtotal.toFixed(2)}`;
    if (desktopTax) desktopTax.innerText = `CA$${tax.toFixed(2)}`;

    // 2. Update Mobile Floating Bar
    const mobileTotal = document.getElementById('mobile-cart-total');
    const mobileTime = document.getElementById('mobile-cart-time-display'); // FIXED ID

    if (mobileTotal) mobileTotal.innerText = totalStr;
    if (mobileTime) mobileTime.innerText = formatTime(time);

    // 3. Mirror items into the Side Panel/Drawer
    const cartItemsHtml = cart.length ? cart.map(i => `
        <div class="d-flex justify-content-between mb-3">
            <span class="small">${i.name}</span>
            <span class="small fw-bold">CA$${parseFloat(i.price).toFixed(2)}</span>
        </div>`).join('') : '<div class="text-muted small">No services selected</div>';

    // Update Desktop Cart List
    const desktopItems = document.getElementById('cart-items');
    if (desktopItems) desktopItems.innerHTML = cartItemsHtml;

    // Update Mobile Drawer Cart List
    const mobileItems = document.getElementById('mobile-cart-items-list'); // FIXED ID
    if (mobileItems) mobileItems.innerHTML = cartItemsHtml;

    // 4. Update Mobile Drawer Calculations
    const mobileCalc = document.getElementById('mobile-calculations-area'); // FIXED ID
    if (mobileCalc) {
        mobileCalc.innerHTML = `
            <div class="d-flex justify-content-between small text-muted mb-1">
                <span>Subtotal</span><span>CA$${subtotal.toFixed(2)}</span>
            </div>
            <div class="d-flex justify-content-between small text-muted mb-1">
                <span>Tax (13%)</span><span>CA$${tax.toFixed(2)}</span>
            </div>
            <div class="d-flex justify-content-between fw-bold mt-2 fs-5">
                <span>Total</span><span>${totalStr}</span>
            </div>
        `;
    }

    // 5. Update Buttons
    const nextBtn = document.getElementById('nextBtn');
    const mobileNextBtn = document.getElementById('mobileNextBtn');

    if (nextBtn) nextBtn.disabled = cart.length === 0;
    if (mobileNextBtn) mobileNextBtn.disabled = cart.length === 0;
}


// === 3. SMART STAFF FILTERING ===
function canStaffDoServices(staffExpertiseStr) {
    if (staffExpertiseStr.includes("All Services")) return true;

    // Check every service in cart against staff expertise keywords
    return cart.every(item => {
        const serviceData = allServices.find(s => s.name === item.name);
        const category = serviceData.category.toLowerCase();
        const expertise = staffExpertiseStr.toLowerCase();

        // Match by Category (e.g., "Nails") or Service Name
        return expertise.includes(category) || expertise.includes(item.name.toLowerCase());
    });
}

function renderStaff() {
    const list = document.getElementById('staff-list');

    list.innerHTML = allStaff.map(s => {
        const canDo = canStaffDoServices(s.expertise);
        const opacity = canDo ? '1' : '0.4';
        const pointer = canDo ? 'pointer' : 'not-allowed';
        const avatar = s.avatar || 'assets/image/default-avatar.jpg'; // Fallback

        return `
        <div class="col-md-6 mb-3" style="opacity: ${opacity}; cursor: ${pointer}" onclick="${canDo ? `selectStaff('${s.name}', this)` : ''}">
            <div class="staff-card-lux p-3 border text-center ${s.name === selectedStaff ? 'active-staff' : ''}">
                <img src="${avatar}" class="staff-img-small mb-2" alt="${s.name}">
                <div class="fw-bold">${s.name}</div>
                <div class="small text-muted">${canDo ? s.expertise : 'Not available for these services'}</div>
            </div>
        </div>`;
    }).join('');
}

function selectStaff(name, el) {
    document.querySelectorAll('.staff-card-lux').forEach(c => c.classList.remove('active-staff'));
    el.querySelector('.staff-card-lux').classList.add('active-staff');
    selectedStaff = name;
    document.getElementById('cart-staff-name').innerText = name === 'Any Staff' ? 'Any Specialist' : `with ${name}`;
    handleMainAction(); // Move to calendar automatically
}

// === 4. DATE & TIME ===
function generateCalendar() {
    const cal = document.getElementById('calendar');
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    cal.innerHTML = "";
    for (let i = 0; i < 14; i++) {
        let d = new Date(); d.setDate(d.getDate() + i);
        cal.innerHTML += `
            <div class="cal-day" onclick="selectDate('${d.toDateString()}', this)">
                <div class="small">${days[d.getDay()]}</div>
                <div class="fw-bold fs-5">${d.getDate()}</div>
            </div>`;
    }
}

function selectDate(date, el) {
    document.querySelectorAll('.cal-day').forEach(d => d.classList.remove('active'));
    el.classList.add('active');
    selectedDate = date;
    renderTimeSlots();
}

function renderTimeSlots() {
    const grid = document.getElementById('time-slots');
    const times = ["10:00 AM", "11:15 AM", "12:30 PM", "2:00 PM", "3:30 PM", "5:00 PM"];
    grid.innerHTML = times.map(t => `<div class="time-lux" onclick="selectTime('${t}', this)">${t}</div>`).join('');
}

function selectTime(t, el) {
    document.querySelectorAll('.time-lux').forEach(tp => tp.classList.remove('active'));
    el.classList.add('active');
    selectedTime = t;
    handleMainAction(); // Move to details automatically
}

// === 5. STEPS & SUBMISSION ===
function goToStep(s) {
    currentStep = s;
    document.getElementById('current-step-num').innerText = s;
    if (s === 2) renderStaff();
    document.querySelectorAll('.step-view').forEach(d => d.classList.add('d-none'));
    const target = document.getElementById(`step-${s}`);
    target.classList.remove('d-none');
    target.classList.add('active-view');

    const btn = document.getElementById('nextBtn');
    const texts = ["Continue", "Continue", "Confirm Details", "Book Appointment"];
    btn.innerText = texts[s - 1];
}

async function handleMainAction() {
    if (currentStep < 4) goToStep(currentStep + 1);
    else submitBooking();
}

async function submitBooking() {
    const btn = document.getElementById('nextBtn');
    btn.innerText = "Processing..."; btn.disabled = true;

    const payload = {
        date: selectedDate,
        time: selectedTime,
        staff: selectedStaff,
        service: cart.map(i => i.name).join(", "),
        total: document.getElementById('cart-total').innerText,
        name: `${document.getElementById('fname').value} ${document.getElementById('lname').value}`,
        email: document.getElementById('email').value,
        phone: document.getElementById('phone').value
    };

    try {
        await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
        alert("✨ Luxury Experience Reserved! See you soon.");
        window.location.href = "/";
    } catch (e) {
        alert("Booking failed. Please check connection.");
        btn.innerText = "Book Appointment"; btn.disabled = false;
    }
}

function formatTime(mins) {
    const h = Math.floor(mins / 60), m = mins % 60;
    return h > 0 ? `${h}h ${m > 0 ? m + 'm' : ''}` : `${m}m`;
}

init();