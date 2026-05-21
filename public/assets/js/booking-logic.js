/**
 * SONIA'S SALON & SPA - FRONTEND BOOKING LOGIC (STAFF BUG FIXED)
 * Fixes: No auto-fetch on calendar load, proper staff handling
 */

// ==================== CONFIGURATION ====================
const API_URL = "https://script.google.com/macros/s/AKfycbw-9qyDyPCKDBpsYxoFyhcH5vrArNdU-oM99VMfIGc6ey7BBrQ94UL1gJbRoT4IOwxnmQ/exec";
const DEPOSIT_THRESHOLD = 200;

// ==================== GLOBAL STATE ====================
let allServices = [];
let allStaff = [];
let cart = [];
let selectedDate = null;
let selectedTime = null;
let currentStep = 1;
let availableSlots = [];
let stripeInitialized = false;
let isFetchingSlots = false;
let isSubmittingBooking = false;  // ← PREVENT DOUBLE SUBMISSION

// ==================== INITIALIZATION ====================
async function init() {
    try {
        showLoader(true);

        const res = await fetch(API_URL);
        const data = await res.json();

        if (!data.success) {
            throw new Error(data.error || 'Failed to load data');
        }

        allServices = data.services || [];
        allStaff = data.staff || [];

        console.log('✓ Loaded services:', allServices.length);
        console.log('✓ Loaded staff:', allStaff.length);

        renderCategories();
        renderServices("Nails");
        generateCalendar();

        setTimeout(() => {
            showLoader(false);
        }, 1000);

    } catch (error) {
        console.error("❌ Initialization Error:", error);
        showLoader(false);
        showErrorNotification('Failed to load booking system. Please refresh the page.');
    }
}

function showLoader(show) {
    const loader = document.getElementById('luxuryLoader');
    if (loader) {
        if (show) {
            loader.classList.remove('hidden');
        } else {
            loader.classList.add('hidden');
        }
    }
}

// ==================== CATEGORIES ====================
function renderCategories() {
    const cats = [...new Set(allServices.map(s => s.category))].filter(c => c);
    const nav = document.getElementById('categoryNav');
    if (!nav) return;

    nav.innerHTML = cats.map((c, i) => `
                <button class="cat-btn ${i === 0 ? 'active' : ''}" onclick="filterCategory('${escapeHtml(c)}', this)">
                    ${escapeHtml(c)}
                </button>
            `).join('');
}

function filterCategory(cat, btn) {
    document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderServices(cat);
}

// ==================== SERVICES ====================
function renderServices(cat) {
    const list = document.getElementById('servicesList');
    if (!list) return;

    const filtered = allServices.filter(s => s.category === cat);

    if (filtered.length === 0) {
        list.innerHTML = '<div class="empty-summary"><i class="bi bi-info-circle"></i><p>No services available in this category</p></div>';
        return;
    }

    list.innerHTML = filtered.map(s => {
        const isSelected = cart.some(i => i.name === s.name);
        const enc = encodeURIComponent(s.name);
        const encCat = encodeURIComponent(s.category);
        const safeDesc = escapeHtml(s.description || '');
        const duration = parseDurationToMinutes(s.duration);

        return `
                <div class="service-card ${isSelected ? 'selected' : ''}" 
                    onclick="selectServiceAndShowStaff('${enc}', ${parseFloat(s.price)}, ${duration}, '${encCat}')">
                    
                    <div class="service-info">
                        <div class="service-name">${escapeHtml(s.name)}</div>
                        ${safeDesc ? `<p class="service-description">${safeDesc}</p>` : ''}
                        
                        <div class="service-meta-tags">
                            <span><i class="bi bi-clock"></i> ${formatDuration(duration)}</span>
                        </div>
                    </div>

                    <div class="service-action">
                        <span class="service-price">CA$${parseFloat(s.price).toFixed(2)}</span>
                        <div class="add-service-btn">
                            <i class="bi ${isSelected ? 'bi-check-circle-fill' : 'bi-plus-circle'}"></i>
                        </div>
                    </div>
                </div>`;
    }).join('');
}

function updateMobileDrawer() {
    const summary = document.getElementById('summaryItems');
    const drawer = document.getElementById('drawerItems');

    if (!summary || !drawer) return;

    drawer.innerHTML = summary.innerHTML;
}

// ==================== STAFF SELECTION MODAL ====================
function selectServiceAndShowStaff(enc, price, duration, encCategory) {
    const name = decodeURIComponent(enc);
    const category = decodeURIComponent(encCategory);

    const idx = cart.findIndex(i => i.name === name);
    if (idx > -1) {
        cart.splice(idx, 1);
        updateCartUI();
        renderServices(category);
        return;
    }

    showStaffPickerModal(name, price, duration, category);
}

function showStaffPickerModal(serviceName, price, duration, category) {
    const eligible = allStaff.filter(s => canStaffHandle(s.expertise, serviceName));

    const modal = document.getElementById('staffPickerModal');
    const title = document.getElementById('staffPickerTitle');
    const container = document.getElementById('staffPickerContainer');

    if (!modal || !title || !container) {
        console.error('Staff picker modal elements not found');
        return;
    }

    title.textContent = serviceName;

    container.innerHTML = `
                <div class="slux-any selected" 
                    onclick="confirmStaffSelection('${encodeURIComponent(serviceName)}', ${price}, ${duration}, '${encodeURIComponent(category)}', '', this)">
                    <div class="slux-check">
                        <svg viewBox="0 0 10 10" fill="none" stroke="#fff" stroke-width="1.5">
                            <polyline points="1.5,5 4,7.5 8.5,2.5"/>
                        </svg>
                    </div>
                    <div class="slux-any-icon"><i class="bi bi-people"></i></div>
                    <div>
                        <div class="slux-name">Any Available Specialist</div>
                        <div class="slux-role">We'll assign the best match for you</div>
                    </div>
                </div>
                
                <div class="slux-grid mt-3">
                    ${eligible.map(s => {
        const initials = s.name ? s.name.slice(0, 2).toUpperCase() : 'NA';
        const isOwner = s.expertise?.toLowerCase().includes('owner');
        const tags = parseStaffTags(s.expertise);
        const avatarUrl = s.avatarurl || s.avatar || '';

        // FIX: Use data attributes instead of onclick with embedded staff name
        return `
                        <div class="staff-card-lux" 
                            data-service-name="${encodeURIComponent(serviceName)}"
                            data-price="${price}"
                            data-duration="${duration}"
                            data-category="${encodeURIComponent(category)}"
                            data-staff-name="${escapeHtml(s.name)}"
                            onclick="confirmStaffSelectionFromCard(this)">
                            <div class="slux-check">
                                <svg viewBox="0 0 10 10" fill="none" stroke="#fff" stroke-width="1.5">
                                    <polyline points="1.5,5 4,7.5 8.5,2.5"/>
                                </svg>
                            </div>
                            <div class="slux-avatar-wrap">
                                ${avatarUrl
                ? `<img class="slux-avatar" src="${avatarUrl}" alt="${escapeHtml(s.name)}"
                                        onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">`
                : ''}
                                <div class="slux-avatar-fallback" style="${avatarUrl ? 'display:none' : ''}">
                                    ${initials}
                                </div>
                                ${isOwner ? `<div class="slux-owner-badge">OWNER</div>` : ''}
                            </div>
                            <div class="slux-name">${escapeHtml(s.name)}</div>
                            <div class="slux-role">${parseStaffRole(s.expertise)}</div>
                            <div class="slux-tags">
                                ${tags.map(t => `<span>${escapeHtml(t)}</span>`).join('')}
                            </div>
                        </div>`;
    }).join('')}
                </div>
            `;

    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
}

// FIX: New function to handle staff selection from data attributes
function confirmStaffSelectionFromCard(el) {
    const serviceName = decodeURIComponent(el.getAttribute('data-service-name'));
    const price = parseFloat(el.getAttribute('data-price'));
    const duration = parseInt(el.getAttribute('data-duration'));
    const category = decodeURIComponent(el.getAttribute('data-category'));
    const staffName = el.getAttribute('data-staff-name');

    console.log('✓ Staff selected:', staffName, 'for service:', serviceName);

    confirmStaffSelection(
        encodeURIComponent(serviceName),
        price,
        duration,
        encodeURIComponent(category),
        staffName,
        el
    );
}

function confirmStaffSelection(encName, price, duration, encCategory, staffName, el) {
    const container = el.closest('#staffPickerContainer');
    if (container) {
        container.querySelectorAll('.staff-card-lux, .slux-any')
            .forEach(c => c.classList.remove('selected'));
    }
    el.classList.add('selected');

    const name = decodeURIComponent(encName);
    const category = decodeURIComponent(encCategory);

    cart.push({
        name: name,
        price: parseFloat(price),
        duration: parseInt(duration),
        staff: staffName || null,
        category: category
    });

    console.log('✓ Service added to cart:', {
        name: name,
        staff: staffName || 'Any Available',
        price: price,
        duration: duration
    });

    setTimeout(() => {
        closeStaffPickerModal();
        updateCartUI();
        renderServices(category);
    }, 300);
}

function closeStaffPickerModal() {
    const modal = document.getElementById('staffPickerModal');
    if (modal) {
        modal.classList.remove('show');
        document.body.style.overflow = '';
    }
}

function parseStaffRole(expertise) {
    if (!expertise) return 'Specialist';
    const first = expertise.split('•')[0].trim();
    return first.length > 30 ? first.slice(0, 28) + '…' : first;
}

function parseStaffTags(expertise) {
    if (!expertise) return [];
    return expertise.split('•')
        .slice(1, 4)
        .map(t => t.trim())
        .filter(t => t.length > 0 && t.length < 22);
}

function canStaffHandle(expertise, serviceName) {
    if (!expertise) return false;

    const exp = expertise.toLowerCase();

    if (exp.includes('all services') || exp.includes('owner')) {
        return true;
    }

    const srv = allServices.find(s => s.name === serviceName);
    if (!srv) return false;

    const cat = srv.category.toLowerCase();
    const catSingular = cat.replace(/s$/, '');
    const srvLower = serviceName.toLowerCase();

    return exp.includes(cat) ||
        exp.includes(catSingular) ||
        exp.includes(srvLower);
}

// ==================== CALENDAR (STEP 2) ====================
function generateCalendar() {
    const cal = document.getElementById('calendarDays');
    if (!cal) return;

    const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    let html = '';

    for (let i = 0; i < 14; i++) {
        const d = new Date();
        d.setDate(d.getDate() + i);
        const ds = d.toDateString();
        const isSelected = ds === selectedDate || (i === 0 && !selectedDate);

        html += `
                <div class="calendar-day ${isSelected ? 'selected' : ''}" 
                    onclick="selectDate('${ds}', this)">
                    <span class="day-name">${days[d.getDay()]}</span>
                    <span class="day-number">${d.getDate()}</span>
                    <span class="day-month">${months[d.getMonth()]}</span>
                </div>`;
    }

    cal.innerHTML = html;

    if (!selectedDate) {
        selectedDate = new Date().toDateString();
    }

    // FIX: DO NOT auto-fetch here!
    // Only fetch when user actually clicks a date
    // The initial calendar load should show empty slots
    const timeSlotsGrid = document.getElementById('timeSlots');
    if (timeSlotsGrid) {
        timeSlotsGrid.innerHTML = '<div class="text-center p-4 text-muted"><i class="bi bi-arrow-left"></i> Select a date to see available times</div>';
    }
}

// ==================== FIX: Only fetch when user clicks date ====================
async function selectDate(ds, el) {
    console.log('📅 Selected date:', ds);

    selectedDate = ds;
    selectedTime = null;

    document.querySelectorAll('.calendar-day').forEach(d => d.classList.remove('selected'));
    el.classList.add('selected');

    const timeSlotsGrid = document.getElementById('timeSlots');
    if (timeSlotsGrid) {
        timeSlotsGrid.innerHTML = '<div class="text-center p-4"><i class="bi bi-hourglass-split"></i> Loading available times...</div>';
    }

    if (isFetchingSlots) {
        console.warn('⚠️ Already fetching slots, ignoring duplicate request');
        return;
    }

    console.log('👤 Services in cart:', cart.length);
    cart.forEach((item, i) => {
        console.log(`  [${i}] ${item.name} - Staff: ${item.staff || 'Any Available'}`);
    });

    await fetchAvailableSlots(ds);
    updateActionButtons();
}

// ==================== FIX: Proper staff parameter handling ====================
async function fetchAvailableSlots(dateString) {
    if (isFetchingSlots) {
        console.warn('⚠️ Already fetching slots, skipping');
        return;
    }

    isFetchingSlots = true;

    try {
        console.log('🔄 Fetching availability for:', dateString);

        // Format date properly
        const dateObj = new Date(dateString);
        const year = dateObj.getFullYear();
        const month = String(dateObj.getMonth() + 1).padStart(2, '0');
        const day = String(dateObj.getDate()).padStart(2, '0');
        const formattedDate = `${year}-${month}-${day}`;

        console.log('📍 Formatted date:', formattedDate);

        // FIX: Check if all services have the same staff
        const staffList = cart.map(item => item.staff || 'Any Available');
        const uniqueStaff = [...new Set(staffList)];

        console.log('👥 Unique staff in cart:', uniqueStaff);

        // If mixed staff, use empty string for "Any Available"
        let staff = '';
        if (uniqueStaff.length === 1 && uniqueStaff[0] !== 'Any Available') {
            staff = uniqueStaff[0];
            console.log('👤 Using specific staff:', staff);
        } else if (uniqueStaff.length > 1) {
            console.warn('⚠️ Warning: Mixed staff in cart, using "Any Available" instead');
            staff = '';
        } else {
            console.log('👥 Using "Any Available Specialist"');
            staff = '';
        }

        const totalDuration = cart.reduce((sum, item) => sum + parseInt(item.duration || 0), 0);
        console.log('⏱️ Total duration:', totalDuration, 'minutes');

        const url = `${API_URL}?action=getAvailability&date=${encodeURIComponent(formattedDate)}&staff=${encodeURIComponent(staff)}&duration=${totalDuration}`;

        console.log('🌐 API URL:', url);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);

        const response = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (!response.ok) {
            throw new Error(`API returned status ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        console.log('📦 API Response:', data);

        if (!data || typeof data !== 'object') {
            throw new Error('Invalid API response format');
        }

        if (data.error) {
            throw new Error(`Backend error: ${data.error}`);
        }

        availableSlots = Array.isArray(data.slots) ? data.slots : [];

        console.log(`✓ Found ${availableSlots.length} available slots`);

        if (availableSlots.length > 0) {
            console.log('Available times:', availableSlots.join(', '));
        }

        renderTimeSlots();

    } catch (error) {
        console.error('❌ Error fetching availability:', error);

        const timeSlotsGrid = document.getElementById('timeSlots');
        if (timeSlotsGrid) {
            timeSlotsGrid.innerHTML = `
                <div class="alert alert-danger" role="alert" style="padding: 15px; border-radius: 8px;">
                    <i class="bi bi-exclamation-circle"></i>
                    <strong>Unable to load availability</strong><br>
                    <small>${error.message}</small><br>
                    <small style="color: #666; margin-top: 8px; display: block;">
                        Please try again or call us at <strong>(555) 123-4567</strong>
                    </small>
                </div>
            `;
        }

        availableSlots = [];

    } finally {
        isFetchingSlots = false;
        console.log('✓ Fetch completed');
    }
}

function renderTimeSlots() {
    const grid = document.getElementById('timeSlots');
    if (!grid) return;

    if (!availableSlots || availableSlots.length === 0) {
        grid.innerHTML = `
    <div class="no-availability-box">
        <i class="bi bi-calendar-x"></i>
        <p>No available slots found.</p>
        <small>Please try a different date or call us at (555) 123-4567</small>
    </div>`;
        return;
    }

    const morning = [], afternoon = [], evening = [];

    availableSlots.forEach(slot => {
        const timeValue = parseTime(slot);
        if (timeValue < 720) morning.push(slot);
        else if (timeValue < 1020) afternoon.push(slot);
        else evening.push(slot);
    });

    grid.innerHTML = `
            ${renderTimeGroup('Morning', morning)}
            ${renderTimeGroup('Afternoon', afternoon)}
            ${renderTimeGroup('Evening', evening)}
        `;
}

function renderTimeGroup(title, slots) {
    return `
                <div class="time-group">
                    <h5 class="time-group-title">${title}</h5>
                    <div class="time-slots-subgrid">
                        ${slots.length > 0
            ? slots.map(t => `<button class="time-slot ${selectedTime === t ? 'selected' : ''}" onclick="selectTime('${t}', this)">${t}</button>`).join('')
            : `<p class="no-slots-text">No availability</p>`
        }
                    </div>
                </div>
            `;
}

function parseTime(timeStr) {
    const [time, modifier] = timeStr.split(' ');
    let [hours, minutes] = time.split(':').map(Number);
    if (modifier === 'PM' && hours !== 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
}

function selectTime(t, el) {
    selectedTime = t;
    document.querySelectorAll('.time-slot').forEach(s => s.classList.remove('selected'));
    el.classList.add('selected');
    updateActionButtons();
}

// ==================== CHECKOUT SUMMARY (STEP 3) ====================
function renderStep3Summary() {
    const container = document.getElementById('appointmentSummaryItems');
    const dateEl = document.getElementById('appointmentSummaryDate');
    const timeEl = document.getElementById('appointmentSummaryTime');
    const deadlineEl = document.getElementById('cancelDeadline');

    if (dateEl && selectedDate) {
        const d = new Date(selectedDate);
        dateEl.textContent = d.toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    }

    if (timeEl && selectedTime) {
        timeEl.textContent = `${selectedTime} (Estimated)`;
    }

    if (deadlineEl && selectedDate && selectedTime) {
        const d = new Date(selectedDate);
        d.setDate(d.getDate() - 1);
        deadlineEl.textContent = `${d.toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric'
        })}, ${selectedTime}`;
    }

    if (container) {
        container.innerHTML = cart.map(item => `
                    <div class="summary-line">
                        <div class="d-flex justify-content-between">
                            <strong>${escapeHtml(item.name)}</strong>
                            <span>CA$${parseFloat(item.price).toFixed(2)}</span>
                        </div>
                        <small class="text-muted">with ${escapeHtml(item.staff || 'Any Available')}</small>
                    </div>
                `).join('');
    }

    const subtotal = cart.reduce((s, i) => s + parseFloat(i.price), 0);
    const tax = subtotal * 0;
    const total = subtotal + tax;

    updateEl('step3Subtotal', `CA$${subtotal.toFixed(2)}`);
    updateEl('step3Total', `CA$${total.toFixed(2)}`);
    updateEl('step3DueAtAppt', `CA$${total.toFixed(2)}`);

    checkPaymentRequirement(total);
}

function checkPaymentRequirement(total) {
    const paymentSection = document.getElementById('paymentSection');

    if (total >= DEPOSIT_THRESHOLD) {
        if (paymentSection) {
            paymentSection.style.display = 'block';

            if (!stripeInitialized && typeof Stripe !== 'undefined') {
                initializeStripe();
            }
        }
    } else {
        if (paymentSection) {
            paymentSection.style.display = 'none';
        }
    }
}

// ==================== CART UI ====================
function updateCartUI() {
    const subtotal = cart.reduce((s, i) => s + parseFloat(i.price), 0);
    const tax = subtotal * 0;
    const total = subtotal + tax;
    const totalDur = cart.reduce((s, i) => s + parseInt(i.duration), 0);

    const fmt = v => `CA$${v.toFixed(2)}`;

    updateEl('subtotal', fmt(subtotal));
    updateEl('tax', fmt(tax));
    updateEl('total', fmt(total));
    updateEl('durationBadge', `<i class="bi bi-clock"></i> ${formatDuration(totalDur)}`);
    updateEl('mobileTotal', fmt(total));
    updateEl('mobileCount', `${cart.length} service${cart.length !== 1 ? 's' : ''} • ${formatDuration(totalDur)}`);

    const items = document.getElementById('summaryItems');
    if (items) {
        if (cart.length === 0) {
            items.innerHTML = `
                        <div class="empty-summary">
                            <i class="bi bi-bag"></i>
                            <p>No services selected</p>
                        </div>
                    `;
        } else {
            items.innerHTML = cart.map(i => `
                        <div class="summary-item">
                            <div class="item-details">
                                <h4>${escapeHtml(i.name)}</h4>
                                <p>${formatDuration(i.duration)}</p>
                                <small class="text-muted">with ${escapeHtml(i.staff || 'Any Specialist')}</small>
                            </div>
                            <div class="item-price">CA$${parseFloat(i.price).toFixed(2)}</div>
                        </div>
                    `).join('');
        }
    }

    updateActionButtons();
}

function updateActionButtons() {
    const p = document.getElementById('primaryActionBtn');
    const m = document.getElementById('mobileActionBtn');
    const s3 = document.getElementById('step3BookBtn');

    let enabled = false;
    let text = 'Continue';

    if (currentStep === 1) {
        enabled = cart.length > 0;
        text = 'Continue to Date & Time';
    }
    else if (currentStep === 2) {
        enabled = selectedDate && selectedTime;
        text = 'Continue to Details';
    }
    else if (currentStep === 3) {
        enabled = validateForm();
        text = 'Book Appointment';
    }

    if (p) {
        p.disabled = !enabled;
        p.textContent = text;
    }
    if (m) {
        m.disabled = !enabled;
        m.textContent = text.replace('Continue to ', '');
    }
    if (s3) {
        s3.disabled = !enabled;
    }
}

// ==================== NAVIGATION ====================
function goToStep(n) {
    currentStep = n;

    document.querySelectorAll('.step-section').forEach(s => s.classList.remove('active'));
    const targetStep = document.getElementById(`step${n}`);
    if (targetStep) {
        targetStep.classList.add('active');
    }

    updateEl('currentStep', String(n));

    document.querySelectorAll('.step-dots .dot').forEach((d, i) => {
        d.classList.toggle('active', i < n);
    });

    if (n === 2) {
        generateCalendar();
    }
    if (n === 3) {
        renderStep3Summary();
    }

    updateActionButtons();

    const scrollStage = document.querySelector('.scroll-stage');
    if (scrollStage) {
        scrollStage.scrollTo(0, 0);
    }
}

function handleMainAction() {
    if (currentStep < 3) {
        goToStep(currentStep + 1);
    } else {
        submitBooking();
    }
}

function validateForm() {
    const form = document.getElementById('contactForm');
    if (!form) return false;

    const inputs = form.querySelectorAll('input[required]');
    return Array.from(inputs).every(i => i.value.trim() !== '');
}

// ==================== STRIPE PAYMENT INTEGRATION ====================
let stripe, cardElement;

function initializeStripe() {
    try {
        const STRIPE_PUBLIC_KEY = 'pk_test_YOUR_KEY_HERE';

        if (!window.Stripe) {
            console.error('Stripe.js not loaded');
            return;
        }

        stripe = Stripe(STRIPE_PUBLIC_KEY);
        const elements = stripe.elements();

        cardElement = elements.create('card', {
            style: {
                base: {
                    fontSize: '16px',
                    color: '#2c2c2c',
                    fontFamily: '"Montserrat", sans-serif',
                    '::placeholder': {
                        color: '#aaa'
                    }
                },
                invalid: {
                    color: '#e74c3c',
                    iconColor: '#e74c3c'
                }
            }
        });

        const cardElementContainer = document.getElementById('card-element');
        if (cardElementContainer) {
            cardElement.mount('#card-element');

            cardElement.on('change', function (event) {
                const displayError = document.getElementById('card-errors');
                if (event.error) {
                    displayError.textContent = event.error.message;
                } else {
                    displayError.textContent = '';
                }
            });
        }

        stripeInitialized = true;
        console.log('✓ Stripe initialized successfully');

    } catch (error) {
        console.error('❌ Error initializing Stripe:', error);
    }
}

async function getPaymentToken() {
    if (!stripe || !cardElement) {
        return null;
    }

    try {
        const { token, error } = await stripe.createToken(cardElement);

        if (error) {
            const displayError = document.getElementById('card-errors');
            if (displayError) {
                displayError.textContent = error.message;
            }
            return null;
        }

        return {
            cardToken: token.id,
            cardLast4: token.card.last4,
            cardBrand: token.card.brand
        };

    } catch (error) {
        console.error('❌ Error creating payment token:', error);
        return null;
    }
}

// ==================== BOOKING SUBMISSION ====================
async function submitBooking() {
    const btn = document.getElementById('step3BookBtn');
    if (!btn) return;

    if (btn.disabled) return;

    btn.disabled = true;
    btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Processing...';

    try {
        const form = document.getElementById('contactForm');
        const fd = new FormData(form);

        const subtotal = cart.reduce((s, i) => s + parseFloat(i.price), 0);
        const tax = subtotal * 0;
        const total = subtotal + tax;
        const totalDuration = cart.reduce((s, i) => s + parseInt(i.duration), 0);

        let paymentInfo = null;
        if (total >= DEPOSIT_THRESHOLD) {
            paymentInfo = await getPaymentToken();

            if (!paymentInfo) {
                throw new Error('Payment authorization required for bookings over CA$' + DEPOSIT_THRESHOLD);
            }
        }

        const payload = {
            date: selectedDate,
            time: selectedTime,
            staff: getMainStaff(),
            services: cart.map(i => `${i.name} (with ${i.staff || 'Any'})`).join(', '),
            total: `CA$${total.toFixed(2)}`,
            totalDuration: totalDuration,
            name: `${fd.get('firstName')} ${fd.get('lastName')}`,
            email: fd.get('email'),
            phone: `${fd.get('countryCode')} ${fd.get('phone')}`,
            notes: fd.get('notes') || '',
            cardToken: paymentInfo?.cardToken || '',
            cardLast4: paymentInfo?.cardLast4 || '',
            cardBrand: paymentInfo?.cardBrand || ''
        };

        console.log('📤 Submitting booking:', payload);

        const response = await fetch(API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'text/plain',
            },
            body: JSON.stringify(payload)
        });

        const result = await response.json();

        console.log('📥 Booking response:', result);

        if (result.status === 'success') {
            showSuccessModal({
                bookingId: result.bookingId,
                email: payload.email,
                date: selectedDate,
                time: selectedTime,
                services: payload.services,
                clientType: result.clientType
            });
        } else if (result.conflict) {
            showErrorNotification('This time slot is no longer available. Please select a different time.');
            goToStep(2);
        } else {
            throw new Error(result.message || 'Booking failed');
        }

    } catch (error) {
        console.error('❌ Booking submission error:', error);
        showErrorNotification(error.message || 'Something went wrong. Please try again or call us at (555) 123-4567');
        btn.disabled = false;
        btn.textContent = 'Book Appointment';
    }
}

function getMainStaff() {
    if (cart.length === 0) return 'Any Available';

    const staffCounts = {};
    cart.forEach(item => {
        const staff = item.staff || 'Any Available';
        staffCounts[staff] = (staffCounts[staff] || 0) + 1;
    });

    return Object.keys(staffCounts).reduce((a, b) =>
        staffCounts[a] > staffCounts[b] ? a : b
    );
}

// ==================== MODALS ====================
function showSuccessModal(data) {
    const m = document.getElementById('successModal');
    if (!m) return;

    updateEl('confirmEmail', data.email);

    if (data.date) {
        const d = new Date(data.date);
        updateEl('confirmDate', d.toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        }));
    }

    updateEl('confirmTime', data.time || '');
    updateEl('confirmServices', data.services || '');

    m.classList.add('show');
    document.body.style.overflow = 'hidden';
}

function closeSuccessModal() {
    window.location.reload();
}

function showErrorNotification(message) {
    alert(message);
}

// ==================== UTILITY FUNCTIONS ====================
function updateEl(id, val) {
    const el = document.getElementById(id);
    if (!el) return;

    if (typeof val === 'string' && val.includes('<')) {
        el.innerHTML = val;
    } else {
        el.textContent = val;
    }
}

function formatDuration(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;

    if (h > 0 && m > 0) {
        return `${h} hr ${m} min`;
    } else if (h > 0) {
        return `${h} hr`;
    } else {
        return `${m} min`;
    }
}

function parseDurationToMinutes(dur) {
    if (!dur) return 0;

    const str = String(dur).toLowerCase();
    let mins = 0;

    const hrs = str.match(/(\d+)\s*h/);
    const ms = str.match(/(\d+)\s*m/);

    if (hrs) mins += parseInt(hrs[1]) * 60;
    if (ms) mins += parseInt(ms[1]);

    return mins || parseInt(str) || 0;
}

function escapeHtml(str) {
    if (!str) return '';

    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function toggleMobileDrawer() {
    const drawer = document.getElementById('mobileDrawer');
    if (drawer) {
        drawer.classList.toggle('open');
    }
}

// ==================== EVENT LISTENERS ====================
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Booking system initializing...');
    init();

    const contactForm = document.getElementById('contactForm');
    if (contactForm) {
        contactForm.addEventListener('input', updateActionButtons);
    }

    const phoneInput = document.querySelector('input[name="phone"]');
    if (phoneInput) {
        phoneInput.addEventListener('input', function (e) {
            let value = e.target.value.replace(/\D/g, '');
            if (value.length > 0) {
                if (value.length <= 3) {
                    value = `(${value}`;
                } else if (value.length <= 6) {
                    value = `(${value.slice(0, 3)}) ${value.slice(3)}`;
                } else {
                    value = `(${value.slice(0, 3)}) ${value.slice(3, 6)}-${value.slice(6, 10)}`;
                }
            }
            e.target.value = value;
        });
    }
});

window.addEventListener('popstate', function (e) {
    if (currentStep > 1) {
        goToStep(currentStep - 1);
    }
});

window.addEventListener('beforeunload', function (e) {
    if (cart.length > 0 && currentStep > 1) {
        e.preventDefault();
        e.returnValue = '';
        return '';
    }
});

console.log('✓ Booking logic loaded successfully');