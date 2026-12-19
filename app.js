import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, updatePassword, EmailAuthProvider, reauthenticateWithCredential, createUserWithEmailAndPassword, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js";
import { getFirestore, collection, addDoc, getDocs, query, serverTimestamp, doc, updateDoc, increment, where, getDoc, setDoc, deleteDoc, onSnapshot, writeBatch, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js"; 

const firebaseConfig = {
    apiKey: "AIzaSyB3bQkI8scEHg36kkxlAalbbCtE4R0Vv8U",
    authDomain: "hanitech-pharmacy-tracker.firebaseapp.com",
    projectId: "hanitech-pharmacy-tracker",
    storageBucket: "hanitech-pharmacy-tracker.firebasestorage.app",
    messagingSenderId: "692991067588",
    appId: "1:692991067588:web:5f0cab885c4aaa64785091"
}; 

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app); 

let allMedicines = [], allCategories = [], allSubcategories = {}, allExpCategories = [], allBranches = [], allCustomers = [], allSales = [], allQuickSales = [], allExpenses = [], allFixed = [], allCreditPayments = [], cart = [];
let currentUserPharmacyId = null, currentUserRole = 'employee', currentUserBranch = 'all', activeBranch = 'all', currentBizType = 'retail', allowedBizType = 'retail', lowStockThreshold = 10;
let lastImportBatchId = localStorage.getItem('hanitech_last_import_batch') || '';

function getSelectedBranch() {
    if (currentUserBranch && currentUserBranch !== 'all') return currentUserBranch;
    const switcher = document.getElementById('globalBranchSwitcher');
    return (switcher && switcher.value) ? switcher.value : (activeBranch || 'all');
}

function requireSpecificBranch(actionLabel = 'ይህን ተግባር ለመመዝገብ') {
    const branch = getSelectedBranch();
    if (!branch || branch === 'all') {
        alert(`⚠️ ${actionLabel} እባክህ መጀመሪያ ከላይ ካለው Branch Switcher ውስጥ የተወሰነ ቅርንጫፍ ምረጥ!`);
        const switcher = document.getElementById('globalBranchSwitcher');
        if (switcher) {
            switcher.focus();
            switcher.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return null;
    }
    return branch;
}

window.onGlobalBranchChange = function(branchVal) {
    if (currentUserBranch && currentUserBranch !== 'all') {
        activeBranch = currentUserBranch;
    } else {
        activeBranch = branchVal || 'all';
    }
    try { localStorage.setItem('hanitech_active_branch', activeBranch); } catch (e) {}

    const badge = document.getElementById('globalBranchStatusBadge');
    if (badge) {
        if (activeBranch === 'all') {
            badge.innerText = '🌍 Viewing All Branches';
            badge.style.background = '#fef3c7';
            badge.style.color = '#b45309';
        } else {
            badge.innerText = `🏢 Active: ${activeBranch}`;
            badge.style.background = 'rgba(16, 185, 129, 0.14)';
            badge.style.color = '#059669';
        }
    }

    // Clear POS cart if switching to a different specific branch so items from another branch aren't mixed
    if (cart.length > 0 && activeBranch !== 'all' && cart.some(c => c.branch && c.branch !== activeBranch)) {
        cart = [];
        renderCart();
    }

    medPage = 1; invPage = 1; posPage = 1; salesHistPage = 1; dailyPage = 1; monthlyPage = 1; expPage = 1; lowPage = 1; purchaseHistPage = 1; reorderPage = 1;

    renderMedList();
    loadInventory();
    renderSellProducts();
    renderSalesHistory();
    renderAllExpensesList();
    loadDailyReport();
    loadMonthlyReport();
    loadDashboard();
    renderUnpaidCredits();
    populateAdjustMedSelect();
    populateTransferMedSelect();
    if (document.getElementById('sub4_4')?.classList.contains('active')) renderPurchaseHistory();
    if (document.getElementById('sub4_5')?.classList.contains('active')) renderAutoReorder();
    updateAlertBadgeCount();
};
let dailyChartInstance = null, expensePieChartInstance = null;
let currentCategoryFilter = 'all';

let medPage = 1, catPage = 1, expPage = 1, lowPage = 1, invPage = 1, salesHistPage = 1, dailyPage = 1, monthlyPage = 1;
let purchaseHistPage = 1, reorderPage = 1;

let unsubMedicines = null, unsubSales = null, unsubExpenses = null, unsubFixed = null, unsubCredit = null, unsubQuickSales = null;
let codeReader = null;

// Number formatting helper
const originalToFixed = Number.prototype.toFixed;
Number.prototype.toFixed = function(digits) {
    let num = Number(this);
    if (isNaN(num)) return originalToFixed.call(this, digits);
    return num.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

// Splash Screen
setTimeout(() => { 
    const splash = document.getElementById('splashScreen'); 
    if(splash) { 
        splash.classList.add('fade-out'); 
        setTimeout(() => { splash.style.display = 'none'; }, 500); 
    } 
}, 1400); 

// Password Eye Toggle on Login Screen
window.togglePasswordVisibility = function() {
    const passInput = document.getElementById('password');
    if (!passInput) return;
    passInput.type = passInput.type === 'password' ? 'text' : 'password';
};

// ==========================================
// 🌟 DRAWER & MOBILE NAVIGATION (Image 2 & 3)
// ==========================================
window.toggleDrawerMenu = function() {
    const drawer = document.getElementById('navDrawer');
    const backdrop = document.getElementById('drawerBackdrop');
    if (!drawer || !backdrop) return;
    if (drawer.classList.contains('open')) {
        closeDrawerMenu();
    } else {
        buildDrawerMenu();
        drawer.classList.add('open');
        backdrop.classList.add('open');
    }
};

window.closeDrawerMenu = function() {
    const drawer = document.getElementById('navDrawer');
    const backdrop = document.getElementById('drawerBackdrop');
    if (drawer) drawer.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
};

function buildDrawerMenu() {
    const container = document.getElementById('drawerMenuContent');
    if (!container) return;

    const currentLang = window.currentLang || 'am';
    const menuTranslations = {
        am: { med: "መድኃኒት", sell: "ሽያጭ", exp: "ወጪዎች", inv: "ክምችት", dash: "ዳሽቦርድ", rep: "ሪፖርቶች", settings: "ሴቲንግ", credit: "ክሬዲት" },
        en: { med: "MEDICINE", sell: "SALES", exp: "EXPENSES", inv: "INVENTORY", dash: "DASHBOARD", rep: "REPORTS", settings: "SETTINGS", credit: "CREDIT" }
    };
    const t = menuTranslations[currentLang] || menuTranslations['en'];
    const isBasic = window.currentUserPlan === 'basic';
    const creditMenuTitle = isBasic ? `${t.credit} <span style="font-size:10px; background:#fef3c7; color:#d97706; padding:2px 6px; border-radius:4px; margin-left:5px; font-weight:bold;">PRO</span>` : t.credit;

    const menuData = [
        {
            section: '📊 ' + t.dash + ' & ' + t.rep,
            items: [
                { id: null, panel: 'panel7', title: 'Dashboard', icon: '📊' },
                { id: 'sub8_1', panel: 'panel8', title: 'General Report', icon: '📄' },
                { id: 'sub8_2', panel: 'panel8', title: 'Daily Report', icon: '📅' },
                { id: 'sub8_3', panel: 'panel8', title: 'Monthly Report', icon: '📆' }
            ]
        },
        {
            section: '💊 ' + t.med,
            items: [
                { id: 'sub1_1', panel: 'panel1', title: 'Medicine List', icon: '📋' },
                { id: 'sub1_2', panel: 'panel1', title: 'Add Medicine', icon: '➕' },
                { id: 'sub1_3', panel: 'panel1', title: 'Categories', icon: '🗂️' }
            ]
        },
        {
            section: '🛒 ' + t.sell,
            items: [
                { id: 'sub2_1', panel: 'panel2', title: 'New Sale', icon: '🛒' },
                { id: 'sub2_2', panel: 'panel2', title: 'Quick Sale', icon: '⚡' },
                { id: 'sub2_3', panel: 'panel2', title: 'Sales History', icon: '📜' }
            ]
        },
        {
            section: '💸 ' + t.exp,
            items: [
                { id: 'sub3_1', panel: 'panel3', title: 'Daily Expense', icon: '💸' },
                { id: 'sub3_2', panel: 'panel3', title: 'Fixed Expense', icon: '🏢' },
                { id: 'sub3_list', panel: 'panel3', title: 'Expense List', icon: '📋' },
                { id: 'sub3_3', panel: 'panel3', title: 'Categories', icon: '🗂️' }
            ]
        },
        {
            section: '📦 ' + t.inv,
            items: [
                { id: 'sub4_1', panel: 'panel4', title: 'Inventory List', icon: '📦' },
                { id: 'sub4_2', panel: 'panel4', title: 'Expiry & Low Stock', icon: '⚠️' },
                { id: 'sub4_3', panel: 'panel4', title: 'Stock Adjust', icon: '🔧' },
                { id: 'sub4_4', panel: 'panel4', title: 'Purchase History', icon: '📥' },
                { id: 'sub4_5', panel: 'panel4', title: 'Auto Re-order', icon: '🛒' }
            ]
        },
        {
            section: '⚙️ SYSTEM',
            items: [
                { id: null, panel: 'panel10', title: creditMenuTitle, icon: '💳' },
                { id: null, panel: 'panel9', title: 'Settings', icon: '⚙️' }
            ]
        }
    ];

    let html = '';
    menuData.forEach(group => {
        html += `<div class="drawer-section"><div class="drawer-sec-title">${group.section}</div>`;
        group.items.forEach(item => {
            const activePanel = document.querySelector('.panel.active');
            const activeSub = document.querySelector('.panel.active .sub-panel.active');
            let isActive = false;
            if (activePanel && activePanel.id === item.panel) {
                if (item.id === null && !activeSub) isActive = true;
                else if (activeSub && activeSub.id === item.id) isActive = true;
            }

            let displayTitle = item.title;
            const cleanTitle = item.title.replace(/<[^>]*>?/gm, '').trim();
            if (currentLang === 'am' && autoTranslations[cleanTitle]) {
                displayTitle = autoTranslations[cleanTitle];
            }
            if (item.title.includes('PRO') && currentLang === 'am') {
                const amText = autoTranslations[cleanTitle] || cleanTitle;
                displayTitle = `${amText} <span style="font-size:10px; background:#fef3c7; color:#d97706; padding:2px 6px; border-radius:4px; margin-left:5px; font-weight:bold;">PRO</span>`;
            }

            let clickAction = (item.panel === 'panel10' && isBasic)
                ? `closeDrawerMenu(); showProPlanModal(event)`
                : `drawerNavClick('${item.panel}', ${item.id ? `'${item.id}'` : 'null'}, '${cleanTitle}')`;

            html += `<div class="drawer-item ${isActive ? 'active' : ''}" onclick="${clickAction}">
                <div class="d-icon-box">${item.icon}</div>
                <div>${displayTitle}</div>
            </div>`;
        });
        html += `</div>`;
    });
    container.innerHTML = html;
}

window.drawerNavClick = function(panelId, subPanelId, title) {
    closeDrawerMenu();
    const titleEl = document.getElementById('currentMobileTabTitle');
    if (titleEl) titleEl.innerText = title;
    switchPage(panelId, subPanelId, null);
    updateBottomNavHighlight(panelId);
};

window.mobileNavClick = function(panelId, subPanelId, element) {
    let title = "Dashboard";
    if(panelId === 'panel1') title = "Medicine List";
    if(panelId === 'panel2') title = "New Sale";
    if(panelId === 'panel9') title = "Settings";
    const titleEl = document.getElementById('currentMobileTabTitle');
    if (titleEl) titleEl.innerText = title;
    switchPage(panelId, subPanelId, null);
    updateBottomNavHighlight(panelId);
};

function updateBottomNavHighlight(panelId) {
    document.querySelectorAll('.mobile-nav-item').forEach(item => item.classList.remove('active'));
    const navItem = document.querySelector(`.mobile-nav-item[data-tab="${panelId}"]`);
    if (navItem) navItem.classList.add('active');
}

// ==========================================
// 🌟 PAGE ROUTING & UI LOGIC
// ==========================================
window.switchPage = function(panelId, subPanelId, element) {
    if (panelId === 'panel10' && window.currentUserPlan === 'basic') {
        showProPlanModal();
        return;
    }

    document.querySelectorAll('.panel').forEach(p => { 
        p.classList.remove('active'); 
        p.style.display = 'none'; 
    });
    document.querySelectorAll('.sub-panel').forEach(sp => { 
        sp.classList.remove('active'); 
        sp.style.display = 'none'; 
    });

    const targetPanel = document.getElementById(panelId);
    if(targetPanel) { 
        targetPanel.classList.add('active'); 
        targetPanel.style.display = 'block'; 
    }

    if(subPanelId) {
        const targetSubPanel = document.getElementById(subPanelId);
        if(targetSubPanel) { 
            targetSubPanel.classList.add('active'); 
            targetSubPanel.style.display = 'block'; 
        }
    }
    
    document.querySelectorAll('.sub-menu label, .menu-header').forEach(el => el.classList.remove('active'));
    if(element) {
        element.classList.add('active');
        const parentMenu = element.closest('.menu-group');
        if(parentMenu) {
            const header = parentMenu.querySelector('.menu-header');
            if(header) header.classList.add('active');
        }
    }
    
    updateBottomNavHighlight(panelId);

    let title = "Dashboard";
    if(panelId === 'panel1') title = "Medicine";
    if(panelId === 'panel2') title = "Sales";
    if(panelId === 'panel3') title = "Expenses";
    if(panelId === 'panel4') title = "Inventory";
    if(panelId === 'panel8') title = "Reports";
    if(panelId === 'panel9') title = "Settings";
    if(panelId === 'panel10') title = "Credit";
    
    if (subPanelId === 'sub1_1') title = "Medicine List";
    if (subPanelId === 'sub1_2') title = "Add Medicine";
    if (subPanelId === 'sub1_3') title = "Categories";
    if (subPanelId === 'sub2_1') title = "New Sale";
    if (subPanelId === 'sub2_2') title = "Quick Sale";
    if (subPanelId === 'sub2_3') title = "Sales History";
    if (subPanelId === 'sub3_1') title = "Daily Expense";
    if (subPanelId === 'sub3_2') title = "Fixed Expense";
    if (subPanelId === 'sub3_list') title = "Expense List";
    if (subPanelId === 'sub3_3') title = "Expense Categories";
    if (subPanelId === 'sub4_1') title = "Inventory List";
    if (subPanelId === 'sub4_2') title = "Expiry & Stock";
    if (subPanelId === 'sub4_3') title = "Stock Adjust";
    if (subPanelId === 'sub8_1') title = "General Report";
    if (subPanelId === 'sub8_2') title = "Daily Report";
    if (subPanelId === 'sub8_3') title = "Monthly Report";
    
    const mobTitle = document.getElementById('currentMobileTabTitle');
    if (mobTitle) mobTitle.innerText = title;

    if(panelId === 'panel9') {
        const settingsBody = document.getElementById('bodySettings');
        if(settingsBody) settingsBody.classList.add('open');
        loadSettingsData(); 
    }
    if(subPanelId === 'sub3_list') { renderAllExpensesList(); }
    if(subPanelId === 'sub2_3') { renderSalesHistory(); }
    if(subPanelId === 'sub4_3') { populateTransferMedSelect(); }
    if(subPanelId === 'sub4_4') { renderPurchaseHistory(); }
    if(subPanelId === 'sub4_5') { renderAutoReorder(); }

    setTimeout(applyUniversalMobileCollapse, 100);
};

window.toggleSection = function(h, b) {
    const header = document.getElementById(h); 
    const body = document.getElementById(b); 
    if (!header || !body) return; 
    if (header.classList.contains('open')) {
        header.classList.remove('open');
        body.classList.remove('open');
    } else {
        header.classList.add('open');
        body.classList.add('open');
    }
};

window.toggleMenu = function(element) {
    const allHeaders = document.querySelectorAll('.menu-header');
    const allSubMenus = document.querySelectorAll('.sub-menu');
    const isCurrentlyOpen = element.classList.contains('open');
    allHeaders.forEach(h => h.classList.remove('open'));
    allSubMenus.forEach(sm => sm.classList.remove('open'));
    if (!isCurrentlyOpen) {
        element.classList.add('open');
        const subMenu = element.nextElementSibling;
        if (subMenu && subMenu.classList.contains('sub-menu')) {
            subMenu.classList.add('open');
        }
    }
};

window.onMedTypeChange = function() {
    const type = document.getElementById('medType').value;
    document.getElementById('medicineOnlyFields').style.display = 'block';
    const optText = type === 'medicine' ? '' : '(Optional)';
    const lblBatch = document.getElementById('lblBatchOpt');
    const lblExpiry = document.getElementById('lblExpiryOpt');
    const lblSupplier = document.getElementById('lblSupplierOpt');
    if (lblBatch) lblBatch.innerText = optText;
    if (lblExpiry) lblExpiry.innerText = optText;
    if (lblSupplier) lblSupplier.innerText = optText;
};  

// ==========================================
// AUTH & LOADING
// ==========================================
async function loadUserHeader(user) {
    try {
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        if (!userDoc.exists()) { 
            alert("⚠️ ይህ አካውንት ከሲስተሙ ተሰርዟል ወይም አልተፈቀደም።"); 
            signOut(auth); 
            return; 
        }
        const userData = userDoc.data();
        currentUserPharmacyId = userData.pharmacyId;
        currentUserRole = (userData.role || 'employee').toString().toLowerCase().trim(); 
        
        const userViewAll = userData.viewAllBranches === true || currentUserRole === 'owner';
        currentUserBranch = userViewAll ? 'all' : (userData.branch || 'all');
        if (currentUserBranch !== 'all') {
            activeBranch = currentUserBranch;
        } else {
            const savedBranch = localStorage.getItem('hanitech_active_branch');
            activeBranch = savedBranch || 'all';
        }

        const userEmail = userData.email || user.email || '';
        document.getElementById('hdrUserEmail').innerText = userEmail;
        const roleElement = document.getElementById('hdrUserRole'); 
        if (currentUserRole === 'owner') { roleElement.innerText = '👑 Owner'; } 
        else if (currentUserRole === 'manager') { roleElement.innerText = '🎯 Manager'; } 
        else if (currentUserRole === 'accountant') { roleElement.innerText = '📊 Accountant'; } 
        else { roleElement.innerText = '👤 Employee'; } 
        
        if (currentUserPharmacyId) {
            const phDoc = await getDoc(doc(db, 'pharmacies', currentUserPharmacyId));
            if (phDoc.exists()) {
                const phData = phDoc.data();
                const phName = phData.name || 'HaniTech Pharmacy';
                document.getElementById('hdrPharmacyName').innerText = phName; 
                const greetSub = document.getElementById('dashGreetingSub');
                if (greetSub) greetSub.innerText = `Welcome to ${phName}`;
                allowedBizType = phData.bizType || 'retail';
                currentBizType = phData.userBizType || allowedBizType; 
                lowStockThreshold = phData.lowStockThreshold || 10; 
                
                if (phData.isSuspended) { 
                    document.getElementById('mainApp').classList.remove('show'); 
                    document.getElementById('loginScreen').classList.remove('hidden'); 
                    await signOut(auth); 
                    return; 
                }
                
                window.currentUserPlan = phData.plan || 'basic'; 
                const currentPlan = window.currentUserPlan;

                const creditMenu = document.getElementById('menu_credit');
                const creditPanel = document.getElementById('panel10');
                
                if (creditMenu && creditPanel) {
                    creditMenu.style.setProperty('display', 'block', 'important'); 
                    creditPanel.style.setProperty('display', 'block', 'important');
                    const creditLabel = creditMenu.querySelector('.menu-header');
                    if (currentPlan === 'basic') {
                        creditPanel.style.setProperty('display', 'none', 'important'); 
                        creditPanel.classList.remove('active');
                        if(creditLabel) {
                            creditLabel.innerHTML = `<div class="m-left"><i>💳</i> <span data-lang="credit">Credit</span> <span style="font-size:10px; background:#fef3c7; color:#d97706; padding:2px 6px; border-radius:4px; margin-left:5px; font-weight:bold;">PRO</span></div>`;
                            creditLabel.onclick = function(e) { e.preventDefault(); e.stopPropagation(); showProPlanModal(e); };
                        }
                    } else {
                        if (creditLabel) {
                            creditLabel.innerHTML = `<div class="m-left"><i>💳</i> <span data-lang="credit">Credit</span></div>`;
                            creditLabel.onclick = function(e) { switchPage('panel10', null, creditLabel); };
                        }
                    }
                }

                const stockTransferSection = document.getElementById('stockTransferSection');
                if (stockTransferSection) {
                    if (currentPlan === 'basic') {
                        stockTransferSection.style.display = 'block';
                        stockTransferSection.style.opacity = '0.5';
                        stockTransferSection.style.cursor = 'pointer';
                        stockTransferSection.onclick = function(e) { e.preventDefault(); showProPlanModal(e); };
                        stockTransferSection.querySelectorAll('input, select, button').forEach(el => { el.style.pointerEvents = 'none'; });
                        const titleEl = stockTransferSection.querySelector('h4');
                        if(titleEl && !titleEl.innerHTML.includes('Pro')) { titleEl.innerHTML += ' <span style="font-size:12px; background:#fef3c7; color:#d97706; padding:2px 8px; border-radius:4px;">👑 Pro</span>'; }
                    } else {
                        stockTransferSection.style.display = 'block';
                        stockTransferSection.style.opacity = '1';
                        stockTransferSection.style.cursor = 'default';
                        stockTransferSection.onclick = null;
                        stockTransferSection.querySelectorAll('input, select, button').forEach(el => { el.style.pointerEvents = 'auto'; });
                    }
                }

                const branchInput = document.getElementById('newBranch');
                if (branchInput) {
                    const branchContainer = branchInput.closest('.input-group')?.parentElement;
                    if (branchContainer) {
                        if (currentPlan === 'basic') {
                            branchContainer.style.opacity = '0.5';
                            branchContainer.style.cursor = 'pointer';
                            branchContainer.onclick = function(e) { e.preventDefault(); e.stopPropagation(); showProPlanModal(e); };
                            branchInput.style.pointerEvents = 'none';
                            const addBtn = branchContainer.querySelector('button');
                            if (addBtn) addBtn.style.pointerEvents = 'none';
                            const branchTitle = document.querySelector('#bodyBranchMgr .sec-title');
                            if (branchTitle && !branchTitle.innerHTML.includes('Pro')) { branchTitle.innerHTML += ' <span style="font-size:12px; background:#fef3c7; color:#d97706; padding:2px 8px; border-radius:4px;">👑 Pro</span>'; }
                        } else {
                            branchContainer.style.opacity = '1';
                            branchContainer.style.cursor = 'default';
                            branchContainer.onclick = null;
                            branchInput.style.pointerEvents = 'auto';
                            const addBtn = branchContainer.querySelector('button');
                            if (addBtn) addBtn.style.pointerEvents = 'auto';
                        }
                    }
                }

                if (phData.darkMode) {
                    document.body.classList.add('dark-mode');
                    const darkToggle = document.getElementById('settingDarkMode');
                    if(darkToggle) darkToggle.checked = true;
                }
                applyLanguage(phData.language || 'am');
            }
        }

        const switcher = document.getElementById('globalBranchSwitcher');
        if (switcher) {
            if (currentUserBranch !== 'all') {
                switcher.innerHTML = `<option value="${currentUserBranch}">${currentUserBranch}</option>`;
                switcher.value = currentUserBranch;
                switcher.disabled = true;
                switcher.style.opacity = '0.85';
                switcher.style.cursor = 'not-allowed';
            } else {
                switcher.disabled = false;
                switcher.style.opacity = '1';
                switcher.style.cursor = 'pointer';
            }
        }

        await applyPermissionsToUI();
        await loadSupportInfo();
        await loadAllData();
    } catch (err) { console.error('loadUserHeader error:', err); }
} 

window.login = async function() {
    const email = document.getElementById('email').value.trim(); const password = document.getElementById('password').value; const errorEl = document.getElementById('loginError'); errorEl.style.display = 'none'; 
    const loginBtn = document.querySelector('.btn-login');
    if(loginBtn) { loginBtn.innerText = '⏳ በመግባት ላይ...'; loginBtn.disabled = true; }
    try { 
        await signInWithEmailAndPassword(auth, email, password); 
        if(loginBtn) { loginBtn.innerText = 'Sign In'; loginBtn.disabled = false; }
    } catch (err) { 
        errorEl.textContent = '⚠️ Invalid Email or Password'; errorEl.style.display = 'block'; 
        if(loginBtn) { loginBtn.innerText = 'Sign In'; loginBtn.disabled = false; }
    }
};

window.forgotPassword = async function() {
    const emailInput = document.getElementById('email');
    const errorEl = document.getElementById('loginError');
    const email = (emailInput?.value || '').trim();
    if (errorEl) errorEl.style.display = 'none';

    if (!email) {
        if (errorEl) {
            errorEl.style.color = '#ef4444';
            errorEl.textContent = '⚠️ እባክዎ መጀመሪያ Email Address ያስገቡ።';
            errorEl.style.display = 'block';
        } else {
            alert('እባክዎ መጀመሪያ Email Address ያስገቡ።');
        }
        emailInput?.focus();
        return;
    }

    try {
        await sendPasswordResetEmail(auth, email);
        if (errorEl) {
            errorEl.style.color = '#10b981';
            errorEl.textContent = `✅ የ Password Reset ሊንክ ወደ ${email} ተልኳል (Spam/Junk ፎልደርንም ይመልከቱ)።`;
            errorEl.style.display = 'block';
        } else {
            alert(`✅ የ Password Reset ሊንክ ወደ ${email} ተልኳል።`);
        }
    } catch (err) {
        let msg = '⚠️ የ Reset ሊንክ መላክ አልተቻለም። Email ትክክል መሆኑን ያረጋግጡ።';
        if (err.code === 'auth/invalid-email') msg = '⚠️ ትክክለኛ ያልሆነ Email ቅርጽ ነው።';
        else if (err.code === 'auth/user-not-found') msg = '⚠️ በዚህ Email የተመዘገበ አካውንት አልተገኘም።';
        if (errorEl) {
            errorEl.style.color = '#ef4444';
            errorEl.textContent = msg;
            errorEl.style.display = 'block';
        } else {
            alert(msg);
        }
    }
}; 

window.logout = function() { 
    if(unsubMedicines) unsubMedicines(); if(unsubSales) unsubSales(); if(unsubExpenses) unsubExpenses(); if(unsubFixed) unsubFixed(); if(unsubCredit) unsubCredit(); if(unsubQuickSales) unsubQuickSales();
    signOut(auth); 
}; 

window.showToast = function(message, type = 'success') {
    const existing = document.querySelector('.toast-notification');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.className = `toast-notification ${type === 'error' ? 'error' : ''}`;
    const icon = type === 'error' ? '❌' : '✅';
    toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
};

window.showProPlanModal = function(e) {
    if(e) e.preventDefault();
    document.getElementById('proPlanModal').classList.add('open');
};

window.formatMoney = function(num) {
    if (num === null || num === undefined || isNaN(num)) return '0.00';
    return parseFloat(num).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

window.formatNum = function(num) {
    if (num === null || num === undefined || isNaN(num)) return '0';
    return parseInt(num).toLocaleString('en-US');
};

window.softRefresh = function(event) {
    const btn = (event && event.currentTarget) || (window.event && window.event.currentTarget);
    const svg = btn ? btn.querySelector('svg') : null;
    if (svg) svg.style.animation = 'spin 1s linear infinite';
    loadAllData().then(() => {
        if (svg) svg.style.animation = 'none';
        showToast('✅ ዳታው በተሳካ ሁኔታ ታድሷል!', 'success');
    }).catch(err => {
        if (svg) svg.style.animation = 'none';
        showToast('❌ ዳታውን ማደስ አልተቻለም።', 'error');
    });
};
    
onAuthStateChanged(auth, async (user) => {
    if (user) { 
        document.getElementById('loginScreen').classList.add('hidden'); 
        document.getElementById('mainApp').classList.add('show'); 
        await loadUserHeader(user); 
    } 
    else { 
        document.getElementById('loginScreen').classList.remove('hidden'); 
        document.getElementById('mainApp').classList.remove('show'); 
        currentUserPharmacyId = null; currentUserRole = 'employee'; currentUserBranch = 'all'; activeBranch = 'all';
        const loginBtn = document.querySelector('.btn-login');
        if (loginBtn) { loginBtn.innerText = 'Sign In'; loginBtn.disabled = false; }
        document.getElementById('email').value = '';
        document.getElementById('password').value = '';
    }
});     

async function loadAllData() {
    if (!currentUserPharmacyId) return; 
    await Promise.all([ loadCategories(), loadExpCategories(), loadBranches(), loadCustomers() ]);
    const today = new Date().toISOString().split('T')[0];
    const thisMonth = new Date().toISOString().slice(0, 7);
    
    if(document.getElementById('dashMonthPicker') && !document.getElementById('dashMonthPicker').value) document.getElementById('dashMonthPicker').value = thisMonth;
    if(document.getElementById('sellDate') && !document.getElementById('sellDate').value) document.getElementById('sellDate').value = today;
    if(document.getElementById('quickDate') && !document.getElementById('quickDate').value) document.getElementById('quickDate').value = today;
    if(document.getElementById('expDate') && !document.getElementById('expDate').value) document.getElementById('expDate').value = today;
    if(document.getElementById('creditDate') && !document.getElementById('creditDate').value) document.getElementById('creditDate').value = today;
    if(document.getElementById('fixMonth') && !document.getElementById('fixMonth').value) document.getElementById('fixMonth').value = thisMonth;
    if(document.getElementById('repDateInput') && !document.getElementById('repDateInput').value) document.getElementById('repDateInput').value = today;
    if(document.getElementById('repMonthInput') && !document.getElementById('repMonthInput').value) document.getElementById('repMonthInput').value = thisMonth;
    if(document.getElementById('dailyReportDate') && !document.getElementById('dailyReportDate').value) document.getElementById('dailyReportDate').value = today;
    if(document.getElementById('monthlyReportMonth') && !document.getElementById('monthlyReportMonth').value) document.getElementById('monthlyReportMonth').value = thisMonth;
    if(document.getElementById('quickBulkDate') && !document.getElementById('quickBulkDate').value) document.getElementById('quickBulkDate').value = today;
    
    renderMedList(); loadInventory(); renderSellProducts(); renderCart(); loadDailyReport(); loadMonthlyReport(); loadDashboard(); toggleReportDatePickers();
    setupRealtimeListeners();
    renderAllExpensesList(); renderSalesHistory();
    populateTransferMedSelect();
    setTimeout(updateAlertBadgeCount, 1500);
} 

function updateAlertBadgeCount() {
    if (!allMedicines) return;
    const branchFilter = getSelectedBranch();
    let count = 0;
    const today = new Date();
    allMedicines.forEach(m => {
        if (branchFilter !== 'all' && m.branch !== branchFilter) return;
        if (m.quantity <= lowStockThreshold) count++;
        if (m.expiry && m.expiry !== '-') {
            const diffDays = Math.ceil((new Date(m.expiry) - today) / (1000 * 60 * 60 * 24));
            if (diffDays <= 30) count++;
        }
    });
    const badge = document.getElementById('hdrAlertBadge');
    if (badge) {
        if (count > 0) {
            badge.innerText = count;
            badge.style.display = 'inline-block';
        } else {
            badge.style.display = 'none';
        }
    }
}

window.checkSystemAlerts = function() {
    if (!allMedicines || allMedicines.length === 0) return; 
    const branchFilter = getSelectedBranch();
    let lowStockAlerts = [];
    let expiryAlerts = [];
    const today = new Date();
    const thresholdDays = 30; 
    allMedicines.forEach(m => {
        if (branchFilter !== 'all' && m.branch !== branchFilter) return;
        if (m.quantity <= lowStockThreshold && m.quantity > 0) {
            lowStockAlerts.push(`📦 <b>${m.name}</b> (Batch: ${m.batch || '-'}) - የቀረው ብዛት: <span style="color:#ef4444; font-weight:bold;">${m.quantity}</span>`);
        } else if (m.quantity === 0) {
            lowStockAlerts.push(`🚫 <b>${m.name}</b> (Batch: ${m.batch || '-'}) - <span style="color:#ef4444; font-weight:bold;">ከክምችት አልቋል!</span>`);
        }
        if (m.expiry && m.expiry !== '-') {
            const expDate = new Date(m.expiry);
            const diffDays = Math.ceil((expDate - today) / (1000 * 60 * 60 * 24));
            if (diffDays < 0) expiryAlerts.push(`⚠️ <b>${m.name}</b> (Batch: ${m.batch || '-'}) - <span style="color:#ef4444; font-weight:bold;">ጊዜው አልፏል!</span> (${m.expiry})`);
            else if (diffDays <= thresholdDays) expiryAlerts.push(`⏳ <b>${m.name}</b> (Batch: ${m.batch || '-'}) - <span style="color:#f59e0b; font-weight:bold;">${diffDays} ቀናት ብቻ ቀርተዋል</span> (${m.expiry})`);
        }
    });
    let alertHtml = '';
    if (lowStockAlerts.length > 0) {
        alertHtml += `<h4 style="color:#ef4444; margin-bottom:10px; border-bottom:1px solid #fee2e2; padding-bottom:5px;">📉 በክምችት እጥረት ላይ ያሉ (${lowStockAlerts.length})</h4>`;
        alertHtml += `<ul style="font-size:13px; margin-bottom:20px; padding-left:15px; line-height:1.6;">${lowStockAlerts.map(a => `<li>${a}</li>`).join('')}</ul>`;
    }
    if (expiryAlerts.length > 0) {
        alertHtml += `<h4 style="color:#f59e0b; margin-bottom:10px; border-bottom:1px solid #fef3c7; padding-bottom:5px;">📅 ጊዜያቸው ሊያልቅ የቀሩ (${expiryAlerts.length})</h4>`;
        alertHtml += `<ul style="font-size:13px; padding-left:15px; line-height:1.6;">${expiryAlerts.map(a => `<li>${a}</li>`).join('')}</ul>`;
    }
    if (alertHtml !== '') {
        const bodyEl = document.getElementById('systemAlertBody');
        if (bodyEl) { bodyEl.innerHTML = alertHtml; document.getElementById('systemAlertModal').classList.add('open'); }
    } else {
        showToast('✅ ምንም አስቸኳይ ማሳወቂያ የለም!', 'success');
    }
}; 

function setupRealtimeListeners() {
    if(unsubMedicines) unsubMedicines(); if(unsubSales) unsubSales(); if(unsubExpenses) unsubExpenses(); if(unsubFixed) unsubFixed(); if(unsubCredit) unsubCredit(); if(unsubQuickSales) unsubQuickSales();

    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const dateLimit = threeMonthsAgo.toISOString().split('T')[0];
    const isRestricted = (currentUserBranch && currentUserBranch !== 'all');

    let medQuery = query(collection(db, 'medicines'), where('pharmacyId', '==', currentUserPharmacyId));
    unsubMedicines = onSnapshot(medQuery, (snapshot) => { let temp = []; snapshot.forEach(doc => { const d = doc.data(); if (!isRestricted || d.branch === currentUserBranch) temp.push({ id: doc.id, ...d }); }); temp.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)); allMedicines = temp; renderMedList(); loadInventory(); renderSellProducts(); loadDashboard(); updateAlertBadgeCount(); if (typeof loadCategories === 'function' && currentUserPharmacyId) { const hasNewCat = allMedicines.some(m => m.category && m.category !== '-' && !allCategories.includes(m.category)); if (hasNewCat) loadCategories(); } setTimeout(applyUniversalMobileCollapse, 100); });
    
    let salesQuery = query(collection(db, 'sales'), where('pharmacyId', '==', currentUserPharmacyId), where('date', '>=', dateLimit));
    unsubSales = onSnapshot(salesQuery, (snapshot) => { let temp = []; snapshot.forEach(doc => { const d = doc.data(); if (!isRestricted || d.branch === currentUserBranch) temp.push({ id: doc.id, ...d }); }); allSales = temp; calculateStockReport(); loadInventory(); loadDailyReport(); loadMonthlyReport(); loadDashboard(); renderSalesHistory(); renderUnpaidCredits(); setTimeout(applyUniversalMobileCollapse, 100); });
    
    let quickQuery = query(collection(db, 'quickSales'), where('pharmacyId', '==', currentUserPharmacyId), where('date', '>=', dateLimit));
    unsubQuickSales = onSnapshot(quickQuery, (snapshot) => { let temp = []; snapshot.forEach(doc => { const d = doc.data(); if (!isRestricted || d.branch === currentUserBranch) temp.push({ id: doc.id, ...d }); }); allQuickSales = temp; loadDailyReport(); loadMonthlyReport(); loadDashboard(); renderSalesHistory(); });
    
    let expQuery = query(collection(db, 'expenses'), where('pharmacyId', '==', currentUserPharmacyId), where('date', '>=', dateLimit));
    unsubExpenses = onSnapshot(expQuery, (snapshot) => { let temp = []; snapshot.forEach(doc => { const d = doc.data(); if (!isRestricted || d.branch === currentUserBranch) temp.push({ id: doc.id, ...d }); }); allExpenses = temp; loadDailyReport(); loadMonthlyReport(); loadDashboard(); renderAllExpensesList(); setTimeout(applyUniversalMobileCollapse, 100); });
    
    let fixQuery = query(collection(db, 'fixedExpenses'), where('pharmacyId', '==', currentUserPharmacyId), where('month', '>=', dateLimit.slice(0,7)));
    unsubFixed = onSnapshot(fixQuery, (snapshot) => { let temp = []; snapshot.forEach(doc => { const d = doc.data(); if (!isRestricted || d.branch === currentUserBranch) temp.push({ id: doc.id, ...d }); }); allFixed = temp; loadMonthlyReport(); loadDashboard(); renderAllExpensesList(); });
    
    let creditQuery = query(collection(db, 'creditPayments'), where('pharmacyId', '==', currentUserPharmacyId), where('date', '>=', dateLimit));
    unsubCredit = onSnapshot(creditQuery, (snapshot) => { let temp = []; snapshot.forEach(doc => { const d = doc.data(); if (!isRestricted || d.branch === currentUserBranch) temp.push({ id: doc.id, ...d }); }); allCreditPayments = temp; renderUnpaidCredits(); });
}

// ==========================================
// 🌐 SETTINGS, SECURITY & TRANSLATIONS
// ==========================================
window.previewLanguage = function(lang) { applyLanguage(lang); };

try {
    const savedLang = localStorage.getItem('hanitech_lang');
    window.currentLang = savedLang || 'am';
} catch(e) {
    window.currentLang = 'am';
}

const autoTranslations = {
    "Medicine": "መድኃኒት", "Sales": "ሽያጭ", "Expenses": "ወጪዎች", "Inventory": "ክምችት", "Dashboard": "ዳሽቦርድ", "Reports": "ሪፖርቶች", "Settings": "ሴቲንግ", "Credit": "ክሬዲት",
    "Medicine List": "የመድኃኒት ዝርዝር", "Add Medicine": "መድኃኒት ጨምር", "Categories": "ምድቦች",
    "New Sale": "አዲስ ሽያጭ", "Quick Sale": "ፈጣን ሽያጭ", "Sales History": "የሽያጭ ታሪክ",
    "Daily Expense": "ዕለታዊ ወጪ", "Fixed Expense": "ቋሚ ወጪ", "Expense List": "የወጪ ዝርዝር",
    "Inventory List": "የክምችት ዝርዝር", "Expiry & Low Stock": "ጊዜ ማለፍ እና ክምችት", "Stock Adjust": "ክምችት አስተካክል", "Purchase History": "የግዢ ታሪክ", "Auto Re-order": "ራስ-ሰር ማዘዣ",
    "General Report": "አጠቃላይ ሪፖርት", "Daily Report": "ዕለታዊ ሪፖርት", "Monthly Report": "ወርሃዊ ሪፖርት",
    "Credit Management": "ክሬዲት አስተዳደር",
    "Sign Out": "ውጣ", "Branch": "ቅርንጫፍ", "Type": "ዓይነት", "Category": "ምድብ", "Sub Cat": "ንዑስ ምድብ",
    "Item Name": "የዕቃ ስም", "Batch": "ባች", "Exp Date": "የሚያልቅበት ቀን", "Supplier": "አቅራቢ",
    "Cost": "የግዢ ዋጋ", "Price": "የሽያጭ ዋጋ", "Qty": "ብዛት", "Action": "ተግባር",
    "All Types": "ሁሉም ዓይነቶች", "All Branches": "ሁሉም ቅርንጫፎች",
    "Show": "አሳይ", "entries": "መዝገቦች", "Page": "ገጽ", "Prev": "ቀዳሚ", "Next": "ቀጣይ",
    "Revenue": "ገቢ", "Net Profit": "ትርፍ", "Transactions": "ግብይቶች",
    "Save": "አስቀምጥ", "Delete": "አጥፋ", "Edit": "አስተካክል", "Close": "ዝጋ", "Print": "አትም", "Search": "ፈልግ"
};

function applyLanguage(lang) {
    window.currentLang = lang;
    try { localStorage.setItem('hanitech_lang', lang); } catch (e) {}

    const menuTranslations = {
        am: { med: "መድኃኒት", sell: "ሽያጭ", exp: "ወጪዎች", inv: "ክምችት", dash: "ዳሽቦርድ", rep: "ሪፖርቶች", settings: "ሴቲንግ", credit: "ክሬዲት" },
        en: { med: "Medicine", sell: "Sales", exp: "Expenses", inv: "Inventory", dash: "Dashboard", rep: "Reports", settings: "Settings", credit: "Credit" }
    };
    const t = menuTranslations[lang] || menuTranslations['en'];
    
    document.querySelectorAll('[data-lang="med"]').forEach(el => el.innerText = t.med);
    document.querySelectorAll('[data-lang="sell"]').forEach(el => el.innerText = t.sell);
    document.querySelectorAll('[data-lang="exp"]').forEach(el => el.innerText = t.exp);
    document.querySelectorAll('[data-lang="inv"]').forEach(el => el.innerText = t.inv);
    document.querySelectorAll('[data-lang="dash"]').forEach(el => el.innerText = t.dash);
    document.querySelectorAll('[data-lang="rep"]').forEach(el => el.innerText = t.rep);
    document.querySelectorAll('[data-lang="settings"]').forEach(el => el.innerText = t.settings);
    document.querySelectorAll('[data-lang="credit"]').forEach(el => el.innerText = t.credit);

    const subMenus = document.querySelectorAll('.sub-menu label');
    subMenus.forEach(el => {
        let text = el.innerText.replace(/[^\w\s&]/g, '').trim();
        if(!text) text = el.innerHTML.replace(/<[^>]*>?/gm, '').trim();
        if (lang === 'am' && autoTranslations[text]) {
            el.innerHTML = el.innerHTML.replace(text, autoTranslations[text]);
        } else if (lang === 'en') {
            const reverseText = Object.keys(autoTranslations).find(key => autoTranslations[key] === text);
            if (reverseText) el.innerHTML = el.innerHTML.replace(text, reverseText);
        }
    });

    const allElements = document.querySelectorAll('button, th, h4, span, div, option, p');
    allElements.forEach(el => {
        if (el.children.length > 0) return; 
        let text = el.innerText || el.textContent;
        if (!text) return;
        text = text.trim();
        const isAmharic = /[\u1200-\u137F]/.test(text);

        if (lang === 'am' && !isAmharic) {
            if (autoTranslations[text]) el.innerText = autoTranslations[text];
        } else if (lang === 'en' && isAmharic) {
            const reverseText = Object.keys(autoTranslations).find(key => autoTranslations[key] === text);
            if (reverseText) el.innerText = reverseText;
        }
    });

    const placeholders = {
        "Search by name or batch...": "በስም ወይም በባች ፈልግ...", "Type to search category...": "ምድብ ለመፈለግ ጻፍ...",
        "Type to search subcategory...": "ንዑስ ምድብ ለመፈለግ ጻፍ...", "Search Product by name or barcode...": "በስም ወይም በባርኮድ ፈልግ...",
        "e.g. Paracetamol": "ለምሳሌ፦ ፓራሲታሞል", "Scan or type barcode...": "ባርኮድ ስካን አድርግ ወይም ጻፍ...",
        "Search...": "ፈልግ...", "Type to search...": "ለመፈለግ ጻፍ..."
    };
    document.querySelectorAll('input').forEach(input => {
        const ph = input.placeholder;
        if (!ph) return;
        const isAmharicPh = /[\u1200-\u137F]/.test(ph);
        if (lang === 'am' && !isAmharicPh && placeholders[ph]) input.placeholder = placeholders[ph];
        else if (lang === 'en' && isAmharicPh) {
            const reversePh = Object.keys(placeholders).find(key => placeholders[key] === ph);
            if (reversePh) input.placeholder = reversePh;
        }
    });

    if(document.getElementById('navDrawer')?.classList.contains('open')) {
        buildDrawerMenu();
    }
}

window.changePassword = async function() {
    const currentPass = document.getElementById('currentPasswordInput').value;
    const newPass = document.getElementById('newPasswordInput').value;
    const confirmPass = document.getElementById('confirmPasswordInput').value;

    if (!currentPass || !newPass || !confirmPass) { alert('⚠️ እባክህ ሁሉንም መስኮች ሙላ።'); return; }
    if (newPass !== confirmPass) { alert('⚠️ አዲሱ የይለፍ ቃል እና ማረጋገጫው አይመሳሰሉም።'); return; }
    if (newPass.length < 6) { alert('⚠️ አዲሱ የይለፍ ቃል ቢያንስ 6 ፊደላት መሆን አለበት።'); return; }

    try {
        const user = auth.currentUser;
        if (!user) return;
        const credential = EmailAuthProvider.credential(user.email, currentPass);
        await reauthenticateWithCredential(user, credential);
        await updatePassword(user, newPass);
        alert('✅ የይለፍ ቃልህ በተሳካ ሁኔታ ተቀይሯል!');
        document.getElementById('currentPasswordInput').value = '';
        document.getElementById('newPasswordInput').value = '';
        document.getElementById('confirmPasswordInput').value = '';
        logActivity(`changed account password`);
    } catch (error) {
        if(error.code === 'auth/wrong-password') alert('❌ የአሁኑ የይለፍ ቃል ስህተት ነው።');
        else alert('❌ ስህተት ተፈጥሯል: ' + error.message);
    }
};

async function loadSupportInfo() {
    try {
        const supportDoc = await getDoc(doc(db, 'settings', 'support'));
        if (supportDoc.exists()) {
            const data = supportDoc.data();
            const pEl = document.getElementById('supportInfoPhone');
            const eEl = document.getElementById('supportInfoEmail');
            const tEl = document.getElementById('supportInfoTelegram');
            if(pEl) pEl.innerText = data.phone || 'Not set';
            if(eEl) eEl.innerText = data.email || 'Not set';
            if(tEl) tEl.innerText = data.telegram || 'Not set';
        }
    } catch(e) { console.error('Support info error:', e); }
}

// ==========================================
// 👥 EMPLOYEE MANAGEMENT
// ==========================================
window.toggleEmpBranchField = function() {
    const viewAll = document.getElementById('empViewAllBranches').checked;
    document.getElementById('empBranchWrapper').style.display = viewAll ? 'none' : 'block';
};

window.resetEmployeeForm = function() {
    document.getElementById('editEmpId').value = '';
    document.getElementById('empEmail').value = '';
    document.getElementById('empEmail').disabled = false;
    document.getElementById('empPassword').value = '';
    document.getElementById('empPassword').placeholder = 'Min 6 characters';
    document.getElementById('empRole').value = 'employee';
    document.getElementById('empBranch').value = 'all';
    document.getElementById('empViewAllBranches').checked = false;
    toggleEmpBranchField();
    document.getElementById('empFormTitle').innerText = '➕ Add New Employee';
    document.getElementById('btnSaveEmp').innerText = '➕ Create Employee';
    document.getElementById('btnCancelEdit').style.display = 'none';
};

window.saveEmployee = async function() {
    const empId = document.getElementById('editEmpId').value;
    const email = document.getElementById('empEmail').value.trim();
    const password = document.getElementById('empPassword').value;
    const role = document.getElementById('empRole').value;
    const branch = document.getElementById('empBranch').value;
    const viewAllBranches = document.getElementById('empViewAllBranches').checked;

    if (!email) { alert('⚠️ ኢሜል ሙላ።'); return; }
    if (!viewAllBranches && (!branch || branch === 'all')) { alert('⚠️ ቅርንጫፍ መምረጥ አለብህ።'); return; }
    if (!empId && (!password || password.length < 6)) { alert('⚠️ ቢያንስ 6 ፊደላት ያለው ፓስወርድ ያስፈልጋል።'); return; }

    try {
        if (empId) {
            await updateDoc(doc(db, 'users', empId), {
                role: role,
                branch: viewAllBranches ? 'all' : branch,
                viewAllBranches: viewAllBranches
            });
            alert('✅ መረጃው ተሻሽሏል!');
        } else {
            const secondaryApp = initializeApp(firebaseConfig, "SecondaryEmployeeCreation_" + Date.now());
            const secondaryAuth = getAuth(secondaryApp);
            try {
                const userCredential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
                await setDoc(doc(db, 'users', userCredential.user.uid), {
                    email: email,
                    role: role,
                    branch: viewAllBranches ? 'all' : branch,
                    viewAllBranches: viewAllBranches,
                    pharmacyId: currentUserPharmacyId,
                    isTempPassword: false,
                    createdAt: serverTimestamp()
                });
                await signOut(secondaryAuth);
            } finally {
                await deleteApp(secondaryApp);
            }
            alert(`✅ ሰራተኛው ተፈጥሯል! (${email})`);
        }
        resetEmployeeForm();
        loadEmployeesList(); 
        logActivity(`saved employee: ${email}`);
    } catch (error) {
        if (error.code === 'auth/email-already-in-use') alert('❌ ይህ ኢሜል አስቀድሞ ተመዝግቧል።');
        else alert('❌ ስህተት: ' + error.message);
    }
};

window.loadEmployeesList = async function() {
    const listEl = document.getElementById('employeeListDisplay');
    if (!listEl) return;
    try {
        const snap = await getDocs(query(collection(db, 'users'), where('pharmacyId', '==', currentUserPharmacyId)));
        let employees = [];
        snap.forEach(doc => { 
            const data = doc.data();
            if (data.email !== document.getElementById('hdrUserEmail').innerText) employees.push({ id: doc.id, ...data }); 
        });

        if (employees.length === 0) {
            listEl.innerHTML = '<p style="text-align:center; color:var(--text-muted); padding:20px;">ምንም ሰራተኛ አልተፈጠረም።</p>';
            return;
        }

        let html = `<table class="data-table"><thead><tr><th>Email</th><th>Role</th><th>Access</th><th>Action</th></tr></thead><tbody>`;
        employees.forEach(emp => {
            const accessText = emp.viewAllBranches ? '<span style="color:#3b82f6; font-weight:bold;">🌍 All Branches</span>' : `<span style="color:#10b981; font-weight:bold;">🏢 ${emp.branch || '-'}</span>`;
            html += `<tr>
                <td><strong>${emp.email}</strong></td>
                <td><span style="text-transform: capitalize; font-size:12px; padding:2px 6px; background:var(--border); border-radius:4px;">${emp.role}</span></td>
                <td>${accessText}</td>
                <td>
                    <button class="action-btn btn-edit" onclick="editEmployee('${emp.id}')">✏️ Edit</button>
                    <button class="action-btn btn-delete" onclick="deleteEmployeeData('${emp.id}', '${emp.email}')">🗑️ Delete</button>
                </td>
            </tr>`;
        });
        html += `</tbody></table>`;
        listEl.innerHTML = html;
    } catch (e) { listEl.innerHTML = '<p style="color:red;">Error loading employees.</p>'; }
};

window.editEmployee = async function(userId) {
    try {
        const docSnap = await getDoc(doc(db, 'users', userId));
        if (!docSnap.exists()) return;
        const data = docSnap.data();
        
        document.getElementById('editEmpId').value = userId;
        document.getElementById('empEmail').value = data.email;
        document.getElementById('empEmail').disabled = true;
        document.getElementById('empPassword').value = '';
        document.getElementById('empPassword').placeholder = '(Leave blank to keep current)';
        document.getElementById('empRole').value = data.role || 'employee';
        document.getElementById('empBranch').value = data.branch === 'all' ? 'all' : data.branch;
        document.getElementById('empViewAllBranches').checked = data.viewAllBranches === true;
        
        toggleEmpBranchField();
        document.getElementById('empFormTitle').innerText = '✏️ Edit Employee';
        document.getElementById('btnSaveEmp').innerText = '💾 Save Changes';
        document.getElementById('btnCancelEdit').style.display = 'block';
        document.getElementById('empFormTitle').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch(e) { alert('Error: ' + e.message); }
};

window.deleteEmployeeData = async function(userId, email) {
    if (!confirm(`⚠️ እርግጠኛ ነህ? የ ${email} መረጃ ከዳታቤዝ ይሰረዛል።`)) return;
    try {
        await deleteDoc(doc(db, 'users', userId));
        alert('✅ የሰራተኛው መረጃ ተሰርዟል።');
        loadEmployeesList();
    } catch(e) { alert('Error: ' + e.message); }
};

window.toggleDarkMode = function(isDark) {
    if (isDark) document.body.classList.add('dark-mode');
    else document.body.classList.remove('dark-mode');
};

async function loadSettingsData() {
    if (!currentUserPharmacyId) return;
    try {
        const phDoc = await getDoc(doc(db, 'pharmacies', currentUserPharmacyId));
        if (phDoc.exists()) {
            const data = phDoc.data();
            document.getElementById('settingPhName').value = data.name || '';
            document.getElementById('settingPhPhone').value = data.phone || '';
            document.getElementById('settingCurrency').value = data.currency || 'ETB';
            document.getElementById('settingLanguage').value = data.language || 'am';
            document.getElementById('settingDarkMode').checked = data.darkMode || false;
            document.getElementById('settingStockLimit').value = data.lowStockThreshold || 10;
            document.getElementById('settingExpiryLimit').value = data.expiryAlertThreshold || 30;
            applyLanguage(data.language || 'am');
            toggleDarkMode(data.darkMode || false);
        }
        const notifDoc = await getDoc(doc(db, 'pharmacies', currentUserPharmacyId, 'settings', 'notifications'));
        if (notifDoc.exists()) {
            const nd = notifDoc.data();
            document.getElementById('notifLowStock').checked = nd.lowStock !== false;
            document.getElementById('notifExpiry').checked = nd.expiry !== false;
            document.getElementById('notifCredit').checked = nd.credit === true;
        }
        const permDoc = await getDoc(doc(db, 'pharmacies', currentUserPharmacyId, 'settings', 'permissions'));
        if (permDoc.exists()) {
            renderPermissionsUI(permDoc.data());
        } else {
            renderPermissionsUI({
                manager: { med: true, sell: true, exp: true, inv: true, dash: true, rep: true, credit: true, settings: true },
                accountant: { med: false, sell: true, exp: true, inv: false, dash: true, rep: true, credit: true, settings: false },
                employee: { med: true, sell: true, exp: false, inv: false, dash: true, rep: false, credit: false, settings: false }
            });
        }
        loadAuditTrail();
        loadEmployeesList();
    } catch (e) { console.error("Error loading settings:", e); }
}
    
async function logActivity(actionText) {
    try {
        const userEmail = document.getElementById('hdrUserEmail').innerText;
        const userName = userEmail.split('@')[0]; 
        await addDoc(collection(db, 'pharmacies', currentUserPharmacyId, 'activities'), {
            user: userName, action: actionText, timestamp: serverTimestamp(), pharmacyId: currentUserPharmacyId
        });
        loadAuditTrail(); 
    } catch (e) { console.error("Audit log failed:", e); }
}

window.clearAuditDisplay = function() {
    if (!confirm('⚠️ በስክሪኑ ላይ ያለውን የእንቅስቃሴ መዝገብ ማጽዳት ትፈልጋለህ?')) return;
    const listEl = document.getElementById('auditTrailList');
    if (listEl) listEl.innerHTML = '<p style="font-size:13px; color:var(--text-muted); text-align: center; padding: 20px;">✨ Activity display cleared.</p>';
};

window.savePharmacyInfo = async function() {
    const name = document.getElementById('settingPhName').value;
    const phone = document.getElementById('settingPhPhone').value;
    try {
        await updateDoc(doc(db, 'pharmacies', currentUserPharmacyId), { name: name, phone: phone });
        document.getElementById('hdrPharmacyName').innerText = name;
        const greetSub = document.getElementById('dashGreetingSub');
        if (greetSub) greetSub.innerText = `Welcome to ${name}`;
        logActivity(`updated pharmacy info (Name: ${name})`);
        alert('✅ Pharmacy Info Saved!');
    } catch (e) { alert('Error: ' + e.message); }
};

window.saveSystemPrefs = async function() {
    const currency = document.getElementById('settingCurrency').value;
    const language = document.getElementById('settingLanguage').value;
    const darkMode = document.getElementById('settingDarkMode').checked;
    try {
        await updateDoc(doc(db, 'pharmacies', currentUserPharmacyId), { currency, language, darkMode });
        logActivity(`updated system preferences`);
        applyLanguage(language); toggleDarkMode(darkMode);
        alert('✅ Preferences Saved!');
    } catch (e) { alert('Error: ' + e.message); }
};

window.saveLimits = async function() {
    const stock = parseInt(document.getElementById('settingStockLimit').value);
    const expiry = parseInt(document.getElementById('settingExpiryLimit').value);
    try {
        await updateDoc(doc(db, 'pharmacies', currentUserPharmacyId), { lowStockThreshold: stock, expiryAlertThreshold: expiry });
        lowStockThreshold = stock; 
        logActivity(`updated limits`);
        alert('✅ Limits Saved!');
    } catch (e) { alert('Error: ' + e.message); }
};

window.saveNotifications = async function() {
    const lowStock = document.getElementById('notifLowStock').checked;
    const expiry = document.getElementById('notifExpiry').checked;
    const credit = document.getElementById('notifCredit').checked;
    try {
        await setDoc(doc(db, 'pharmacies', currentUserPharmacyId, 'settings', 'notifications'), { lowStock, expiry, credit }, { merge: true });
        logActivity(`updated notification settings`);
        alert('✅ Notifications Saved!');
    } catch (e) { alert('Error: ' + e.message); }
};

function renderPermissionsUI(perms) {
    const grid = document.getElementById('permissionGrid');
    if(!grid) return;
    const tabs = [
        { id: 'med', icon: '💊', label: 'Medicine' }, { id: 'sell', icon: '🛒', label: 'Sales' },
        { id: 'exp', icon: '💸', label: 'Expenses' }, { id: 'inv', icon: '📦', label: 'Inventory' },
        { id: 'dash', icon: '📊', label: 'Dashboard' }, { id: 'rep', icon: '📄', label: 'Reports' },
        { id: 'credit', icon: '💳', label: 'Credit' }, { id: 'settings', icon: '⚙️', label: 'Settings' }
    ];
    const roles = [
        { id: 'manager', icon: '🎯', name: 'Manager' },
        { id: 'accountant', icon: '📊', name: 'Accountant' },
        { id: 'employee', icon: '👤', name: 'Employee' }
    ];
    let html = '';
    roles.forEach(role => {
        html += `<div class="role-card"><div class="role-header"><span>${role.icon}</span><h4>${role.name}</h4></div>`;
        tabs.forEach(tab => {
            const checked = perms[role.id] && perms[role.id][tab.id] ? 'checked' : '';
            html += `<div class="perm-row"><span>${tab.icon} ${tab.label}</span><label class="toggle-switch"><input type="checkbox" id="perm_${role.id}_${tab.id}" ${checked}><span class="slider"></span></label></div>`;
        });
        html += `</div>`;
    });
    grid.innerHTML = html;
}

window.savePermissions = async function() {
    const roles = ['manager', 'accountant', 'employee'];
    const tabs = ['med', 'sell', 'exp', 'inv', 'dash', 'rep', 'credit', 'settings'];
    let newData = {};
    roles.forEach(role => {
        newData[role] = {};
        tabs.forEach(tab => { newData[role][tab] = document.getElementById(`perm_${role}_${tab}`).checked; });
    });
    try {
        await setDoc(doc(db, 'pharmacies', currentUserPharmacyId, 'settings', 'permissions'), newData);
        logActivity(`updated employee permissions`);
        alert('✅ Permissions Updated!');
    } catch (e) { alert('Error: ' + e.message); }
};

async function loadAuditTrail() {
    const listEl = document.getElementById('auditTrailList');
    if (!listEl) return;
    try {
        const q = query(collection(db, 'pharmacies', currentUserPharmacyId, 'activities'), orderBy('timestamp', 'desc'), limit(10));
        const snap = await getDocs(q);
        if (snap.empty) { listEl.innerHTML = '<p style="font-size:13px; color:var(--text-muted);">No recent activity found.</p>'; return; }
        let html = '';
        snap.forEach(doc => {
            const data = doc.data();
            const date = data.timestamp ? data.timestamp.toDate().toLocaleString() : 'Just now';
            const initials = data.user.substring(0, 2).toUpperCase();
            html += `<div class="audit-item"><div class="audit-avatar">${initials}</div><div class="audit-content"><div class="audit-text"><strong>${data.user}</strong> ${data.action}.</div><div class="audit-time">${date}</div></div></div>`;
        });
        listEl.innerHTML = html;
    } catch (e) { listEl.innerHTML = '<p style="color:red; font-size:12px;">Error loading activity.</p>'; }
}

async function applyPermissionsToUI() {
    if (!currentUserPharmacyId) return;
    if (currentUserRole === 'owner') return; 
    try {
        const permDoc = await getDoc(doc(db, 'pharmacies', currentUserPharmacyId, 'settings', 'permissions'));
        if (!permDoc.exists()) return; 
        const perms = permDoc.data();
        const myPerms = perms[currentUserRole]; 
        if (!myPerms) return;
        if (!myPerms.med) { document.getElementById('panel1').style.display = 'none'; document.getElementById('menu_med').style.display = 'none'; }
        if (!myPerms.sell) { document.getElementById('panel2').style.display = 'none'; document.getElementById('menu_sell').style.display = 'none'; }
        if (!myPerms.exp) { document.getElementById('panel3').style.display = 'none'; document.getElementById('menu_exp').style.display = 'none'; }
        if (!myPerms.inv) { document.getElementById('panel4').style.display = 'none'; document.getElementById('menu_inv').style.display = 'none'; }
        if (!myPerms.dash) { document.getElementById('panel7').style.display = 'none'; document.getElementById('menu_dash').style.display = 'none'; }
        if (!myPerms.rep) { document.getElementById('panel8').style.display = 'none'; document.getElementById('menu_rep').style.display = 'none'; }
        if (!myPerms.credit) { 
            document.getElementById('panel10').style.display = 'none'; 
            if (window.currentUserPlan !== 'basic') {
                document.getElementById('menu_credit').style.display = 'none'; 
            }
        }
        if (!myPerms.settings) { document.getElementById('panel9').style.display = 'none'; document.getElementById('menu_settings').style.display = 'none'; }
    } catch (e) { console.error("Error applying permissions:", e); }
}

window.backupData = function() {
    try {
        const data = { medicines: allMedicines, categories: allCategories, branches: allBranches, customers: allCustomers, sales: allSales, quickSales: allQuickSales, expenses: allExpenses, fixedExpenses: allFixed, exportDate: new Date().toISOString() };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `hanitech_backup_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
        logActivity("downloaded system backup");
    } catch (e) { alert("Error downloading backup: " + e.message); }
};

window.restoreData = function(event) { alert('Restore feature coming soon'); };

window.resetAllData = async function() {
    if (!confirm('🚨 እርግጠኛ ነህ? ይህ ድርጊት ሁሉንም መድኃኒቶች፣ ሽያጮች፣ ወጪዎች እና ደንበኞችን በቋሚነት ያጠፋል!')) return;
    if (!confirm('የመጨረሻ ማረጋገጫ: ዳታውን ለመሰረዝ እርግጠኛ ነህ?')) return;
    try {
        const collectionsToDelete = ['medicines', 'sales', 'quickSales', 'expenses', 'fixedExpenses', 'creditPayments', 'purchaseHistory'];
        let totalDeleted = 0;
        for (const colName of collectionsToDelete) {
            const q = query(collection(db, colName), where('pharmacyId', '==', currentUserPharmacyId));
            const snap = await getDocs(q);
            let batch = writeBatch(db); let count = 0;
            for (const docSnap of snap.docs) {
                batch.delete(doc(db, colName, docSnap.id)); count++; totalDeleted++;
                if (count === 500) { await batch.commit(); batch = writeBatch(db); count = 0; }
            }
            if (count > 0) await batch.commit();
        }
        alert(`✅ ሁሉም ዳታ ተሰርዟል! (${totalDeleted} መዝገቦች)`);
        logActivity(`system data reset`);
        location.reload();
    } catch (e) { alert('Error deleting data: ' + e.message); }
};

// ==========================================
// 🖨️ PRINT RECEIPT & SCANNER
// ==========================================
window.printReceipt = function(saleId) {
    const sale = allSales.find(s => s.id === saleId);
    if (!sale) { alert('Sale not found'); return; }
    const phName = document.getElementById('hdrPharmacyName').innerText;
    const receiptHtml = `
        <div style="text-align:center; margin-bottom: 20px;"><h2 style="font-size: 20px; font-weight: bold; margin-bottom: 5px;">${phName}</h2><p style="font-size: 12px; margin: 0;">Receipt</p></div>
        <div style="border-bottom: 1px dashed #000; margin-bottom: 10px; padding-bottom: 10px;">
            <p style="margin: 2px 0; font-size: 12px;">Date: ${sale.date}</p>
            <p style="margin: 2px 0; font-size: 12px;">Receipt No: ${sale.receipt || sale.id.slice(-6).toUpperCase()}</p>
            <p style="margin: 2px 0; font-size: 12px;">Customer: ${sale.customer || 'Walk-in'}</p>
        </div>
        <table style="width: 100%; font-size: 12px; margin-bottom: 10px;">
            <thead><tr style="border-bottom: 1px dashed #000;"><th style="text-align: left; padding-bottom: 5px;">Item</th><th style="text-align: center; padding-bottom: 5px;">Qty</th><th style="text-align: right; padding-bottom: 5px;">Total</th></tr></thead>
            <tbody><tr><td style="padding-top: 5px;">${sale.medicineName}</td><td style="text-align: center; padding-top: 5px;">${sale.quantity}</td><td style="text-align: right; padding-top: 5px;">${sale.total.toFixed(2)}</td></tr></tbody>
        </table>
        <div style="border-top: 1px dashed #000; padding-top: 10px; font-size: 12px;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 5px;"><span>Subtotal:</span><strong>${sale.total.toFixed(2)} ETB</strong></div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 5px;"><span>Paid:</span><strong>${(sale.paidAmount !== undefined ? sale.paidAmount : sale.total).toFixed(2)} ETB</strong></div>
            ${sale.paidAmount !== undefined && sale.paidAmount < sale.total ? `<div style="display: flex; justify-content: space-between; margin-bottom: 5px;"><span>Unpaid (Credit):</span><strong>${(sale.total - sale.paidAmount).toFixed(2)} ETB</strong></div>` : ''}
            <div style="display: flex; justify-content: space-between; margin-bottom: 5px;"><span>Payment Method:</span><strong style="text-transform: uppercase;">${sale.paymentMethod}</strong></div>
        </div>
        <div style="text-align: center; margin-top: 20px; font-size: 11px;"><p>Thank you for your business!</p><p>Powered by HaniTech</p></div>
    `;
    document.getElementById('printableReceipt').innerHTML = receiptHtml;
    document.getElementById('receiptModal').classList.add('open');
};

window.startScanner = async function() {
    const modal = document.getElementById('barcodeModal');
    const container = document.getElementById('scannerContainer');
    const video = document.getElementById('scannerVideo');
    const status = document.getElementById('scannerStatus');

    modal.classList.add('open');
    if (status) status.textContent = 'Starting camera…';

    // Always stop any previous camera session before starting a new one.
    window.stopScanner();

    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (status) status.textContent = 'Camera requires a secure HTTPS connection. Open this app using its GitHub Pages HTTPS address.';
        return;
    }
    if (!window.ZXing || !window.ZXing.BrowserMultiFormatReader) {
        if (status) status.textContent = 'Barcode scanner library did not load. Check your internet connection and reload the app.';
        return;
    }
    if (!container || !video) {
        if (status) status.textContent = 'Scanner preview could not be initialized. Please reload the app.';
        return;
    }

    try {
        codeReader = new ZXing.BrowserMultiFormatReader();

        // Pass a real VIDEO element to ZXing (not the surrounding DIV).
        // Ask the browser for the rear-facing camera on phones.
        const constraints = {
            audio: false,
            video: {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 }
            }
        };

        if (status) status.textContent = 'Allow camera access when your browser asks.';

        await codeReader.decodeFromConstraints(constraints, video, (result, err) => {
            if (result) {
                const barcodeText = String(result.text || '').trim();
                if (!barcodeText) return;

                window.stopScanner();
                modal.classList.remove('open');

                const med = allMedicines.find(m => {
                    const barcode = String(m.barcode ?? '').trim();
                    const name = String(m.name ?? '').trim();
                    const batch = String(m.batch ?? '').trim();
                    return barcode === barcodeText || name.toLowerCase() === barcodeText.toLowerCase() || batch === barcodeText;
                });

                if (med) {
                    addToCart(med.id, 1);
                } else {
                    alert(`⚠️ Barcode "${barcodeText}" ከምንም መድኃኒት ጋር አልተገናኘም።`);
                }
                return;
            }

            // These are normal while the camera is searching between frames.
            if (err && !['NotFoundException', 'ChecksumException', 'FormatException'].includes(err.name)) {
                if (status) status.textContent = 'Scanner error: ' + (err.message || err.name || 'Unable to read camera.');
            }
        });

        if (status) status.textContent = 'Camera is active. Point it at a barcode.';
    } catch (error) {
        window.stopScanner();
        let message = 'Could not start the camera.';
        if (error && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')) {
            message = 'Camera permission was denied. Allow Camera access in your browser settings, then try again.';
        } else if (error && error.name === 'NotFoundError') {
            message = 'No camera was found on this device.';
        } else if (error && error.name === 'NotReadableError') {
            message = 'Camera is already being used by another app. Close it and try again.';
        } else if (error && error.name === 'OverconstrainedError') {
            message = 'The requested camera is unavailable. Try another camera or device.';
        } else if (error && error.message) {
            message += ' ' + error.message;
        }
        if (status) status.textContent = message;
        else alert(message);
    }
};

window.stopScanner = function() {
    if (codeReader) {
        try { codeReader.reset(); } catch (e) { /* ignore camera cleanup errors */ }
        codeReader = null;
    }
    const video = document.getElementById('scannerVideo');
    if (video && video.srcObject) {
        video.srcObject.getTracks().forEach(track => track.stop());
        video.srcObject = null;
    }
};

window.showCustomerProfile = function(customerName) {
    const modalBody = document.getElementById('customerModalBody');
    const cSales = allSales.filter(s => s.customer === customerName);
    let totalDebt = 0; let historyHtml = '';
    cSales.sort((a,b) => new Date(b.date) - new Date(a.date));
    cSales.forEach(s => {
        const paid = s.paidAmount !== undefined ? s.paidAmount : s.total;
        const unpaid = s.total - paid;
        if (unpaid > 0) totalDebt += unpaid;
        historyHtml += `<div style="padding: 12px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between;"><div><div style="font-weight: 600; color: var(--text-main);">${s.medicineName}</div><div style="font-size: 12px; color: var(--text-muted);">${s.date} | Qty: ${s.quantity}</div></div><div style="text-align: right;"><div style="font-weight: 700; color: #10b981;">${paid.toFixed(2)} ETB</div>${unpaid > 0 ? `<div style="font-size: 11px; color: #ef4444;">Debt: ${unpaid.toFixed(2)}</div>` : ''}</div></div>`;
    });
    modalBody.innerHTML = `
        <div style="text-align: center; margin-bottom: 20px;"><div style="width: 60px; height: 60px; border-radius: 50%; background: rgba(16, 185, 129, 0.1); color: #10b981; display: flex; align-items: center; justify-content: center; font-size: 24px; margin: 0 auto 10px;">👤</div><h3 style="font-size: 18px; font-weight: 800; margin-bottom: 5px;">${customerName}</h3></div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 20px;">
            <div style="background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 15px; text-align: center;"><div style="font-size: 12px; color: var(--text-muted);">Total Purchases</div><div style="font-size: 18px; font-weight: 800; color: var(--text-main);">${cSales.length}</div></div>
            <div style="background: rgba(239, 68, 68, 0.05); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 8px; padding: 15px; text-align: center;"><div style="font-size: 12px; color: #ef4444;">Current Debt</div><div style="font-size: 18px; font-weight: 800; color: #ef4444;">${totalDebt.toFixed(2)} ETB</div></div>
        </div>
        <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 10px; border-bottom: 1px solid var(--border); padding-bottom: 10px;">📜 Purchase History</h4>
        <div style="max-height: 300px; overflow-y: auto;">${historyHtml || '<p style="text-align: center; color: var(--text-muted); padding: 20px;">No purchases found.</p>'}</div>
    `;
    document.getElementById('customerModal').classList.add('open');
};

// ==========================================
// 🔄 CATEGORIES, BRANCHES & CUSTOMERS
// ==========================================
window.populateTransferMedSelect = function() {
    const fromBranch = document.getElementById('transferFromBranch')?.value;
    const searchVal = (document.getElementById('transferSearchInput')?.value || '').toLowerCase();
    const sel = document.getElementById('transferMedId'); if(!sel) return;
    sel.innerHTML = '<option value="">-- Select Item --</option>';
    let filtered = allMedicines.filter(m => m.quantity > 0);
    if (fromBranch && fromBranch !== 'all') filtered = filtered.filter(m => m.branch === fromBranch);
    if (searchVal) filtered = filtered.filter(m => (m.name||'').toLowerCase().includes(searchVal) || (m.batch||'').toLowerCase().includes(searchVal));
    filtered.forEach(m => { sel.innerHTML += `<option value="${m.id}">${m.name} (${m.branch || 'Main'}) - Batch: ${m.batch || '-'} - Qty: ${m.quantity}</option>`; });
};

window.transferStock = async function() {
    const fromBranch = document.getElementById('transferFromBranch').value;
    const toBranch = document.getElementById('transferToBranch').value;
    const medId = document.getElementById('transferMedId').value;
    const qty = parseInt(document.getElementById('transferQty').value);
    if (!fromBranch || !toBranch || !medId || isNaN(qty) || qty <= 0) { alert('Fill all fields correctly'); return; }
    if (fromBranch === toBranch) { alert('Cannot transfer to same branch'); return; }
    const med = allMedicines.find(m => m.id === medId);
    if (!med) return;
    if (med.quantity < qty) { alert('Not enough stock'); return; }
    try {
        await updateDoc(doc(db, 'medicines', medId), { quantity: increment(-qty) });
        const existingInDest = allMedicines.find(m => m.name === med.name && m.batch === med.batch && m.branch === toBranch);
        if (existingInDest) { await updateDoc(doc(db, 'medicines', existingInDest.id), { quantity: increment(qty) }); } 
        else { await addDoc(collection(db, 'medicines'), { type: med.type, category: med.category, subcategory: med.subcategory, name: med.name, batch: med.batch, expiry: med.expiry, supplier: med.supplier, cost: med.cost, price: med.price, quantity: qty, branch: toBranch, createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId }); }
        logActivity(`transferred ${qty} units of ${med.name} from ${fromBranch} to ${toBranch}`);
        alert(`✅ Transferred ${qty} units!`);
        document.getElementById('transferQty').value = '';
    } catch(e) { alert('Error: ' + e.message); }
};

async function loadCategories() {
    try {
        const snap = await getDocs(query(collection(db, 'categories'), where('pharmacyId', '==', currentUserPharmacyId)));
        const catSet = new Set();
        allSubcategories = {};
        const catPromises = [];
        snap.forEach(doc => { 
            const catName = (doc.data().name || '').trim();
            if (catName) {
                catSet.add(catName);
                catPromises.push(loadSubcategoriesForCategory(catName));
            }
        });
        // Also include categories present on imported/saved medicines
        allMedicines.forEach(m => {
            const mCat = (m.category || '').trim();
            if (mCat && mCat !== '-') catSet.add(mCat);
        });
        allCategories = Array.from(catSet).sort((a, b) => a.localeCompare(b));

        const catList = document.getElementById('categoryList');
        if (catList) catList.innerHTML = allCategories.map(c => `<option value="${c}">`).join('');

        const invCatList = document.getElementById('filterCategoryInv');
        if (invCatList) {
            const prevInvVal = invCatList.value || 'all';
            invCatList.innerHTML = '<option value="all">All Categories</option>' + allCategories.map(c => `<option value="${c}">${c}</option>`).join('');
            invCatList.value = allCategories.includes(prevInvVal) ? prevInvVal : 'all';
        }

        await Promise.all(catPromises);
        renderCategoryList();
        loadSubcategoriesForSelectedCategory();
        if (typeof renderSellProducts === 'function') renderSellProducts();
    } catch(e) { console.error(e); }
} 

async function loadSubcategoriesForCategory(catName) {
    try {
        const snap = await getDocs(query(collection(db, 'subcategories'), where('pharmacyId', '==', currentUserPharmacyId), where('categoryName', '==', catName)));
        allSubcategories[catName] = []; snap.forEach(doc => { allSubcategories[catName].push({ id: doc.id, ...doc.data() }); });
    } catch(e) { console.error(e); }
}

window.loadSubcategoriesForSelectedCategory = function() {
    const catName = document.getElementById('medCategory').value; 
    const subList = document.getElementById('subCategoryList'); if(!subList) return;
    subList.innerHTML = '';
    if (catName && allSubcategories[catName]) allSubcategories[catName].forEach(sub => { subList.innerHTML += `<option value="${sub.name}">`; }); 
};

function renderCategoryList() {
    const tableBody = document.getElementById('catTableBody'); if(!tableBody) return;
    const rowsPerPage = parseInt(document.getElementById('catRowsPerPage').value) || 10;
    if(allCategories.length === 0) { tableBody.innerHTML = '<tr><td colspan="3" style="text-align:center;">No categories found.</td></tr>'; document.getElementById('catPageInfo').innerText = `Page 1 of 1`; return; }
    const totalPages = Math.ceil(allCategories.length / rowsPerPage);
    if(catPage > totalPages) catPage = totalPages;
    if(catPage < 1) catPage = 1;
    const start = (catPage - 1) * rowsPerPage;
    const paginated = allCategories.slice(start, start + rowsPerPage);
    let htmlTable = '';
    paginated.forEach(c => {
        const subsHtml = (allSubcategories[c] || []).map(sub => `<span style="font-size:11px; margin:2px; background:var(--border); padding:2px 6px; border-radius:4px; display:inline-block;">${sub.name} <span onclick="deleteSubcategory('${c}', '${sub.id}', '${sub.name}')" style="cursor:pointer; color:#ef4444; font-weight:bold;">×</span></span>`).join('');
        htmlTable += `<tr><td><strong>${c}</strong></td><td>${subsHtml || '-'}</td><td><button class="action-btn btn-delete" onclick="deleteCategory('${c}')">🗑️ Delete</button></td></tr>`;
    });
    tableBody.innerHTML = htmlTable;
    document.getElementById('catPageInfo').innerText = `Page ${catPage} of ${totalPages}`;
    document.getElementById('btnPrevCat').disabled = catPage === 1;
    document.getElementById('btnNextCat').disabled = catPage === totalPages;
} 

window.changeCatPage = function(dir) { catPage += dir; renderCategoryList(); };

window.addCategoryWithSub = async function() {
    const catName = document.getElementById('newCat').value.trim(); 
    const subName = document.getElementById('newSubCatDirect').value.trim();
    if(!catName) return alert('Please enter a main category name');
    try { 
        await setDoc(doc(db, 'categories', currentUserPharmacyId + '_' + catName), { name: catName, pharmacyId: currentUserPharmacyId }); 
        if(subName) await addDoc(collection(db, 'subcategories'), { name: subName, categoryName: catName, pharmacyId: currentUserPharmacyId });
        document.getElementById('newCat').value = ''; document.getElementById('newSubCatDirect').value = '';
        loadCategories(); logActivity(`added new category: ${catName}`); alert('✅ Category added!');
    } catch(e) { alert(e.message); }
}; 

window.deleteCategory = async function(name) {
    if(!confirm('Delete this category and all its subcategories?')) return;
    try { await deleteDoc(doc(db, 'categories', currentUserPharmacyId + '_' + name)); const subs = allSubcategories[name] || []; for(let s of subs) { await deleteDoc(doc(db, 'subcategories', s.id)); } loadCategories(); logActivity(`deleted category: ${name}`); } catch(e) { alert(e.message); }
}; 

window.deleteSubcategory = async function(catName, subId, subName) {
    if(!confirm('Delete this subcategory?')) return;
    try { await deleteDoc(doc(db, 'subcategories', subId)); loadCategories(); } catch(e) { alert(e.message); }
};

async function loadExpCategories() {
    try {
        const snap = await getDocs(query(collection(db, 'expenseCategories'), where('pharmacyId', '==', currentUserPharmacyId)));
        allExpCategories = []; 
        const select = document.getElementById('expCat'); if(select) select.innerHTML = '<option value="">-- Select Category --</option>';
        const fixSelect = document.getElementById('fixCat'); if(fixSelect) fixSelect.innerHTML = '<option value="">-- Select Category --</option>';
        const listCat = document.getElementById('listFilterCategory'); if(listCat) listCat.innerHTML = '<option value="all">All Categories</option>';
        snap.forEach(doc => { 
            const catName = doc.data().name; 
            allExpCategories.push(catName); 
            if(select) select.innerHTML += `<option value="${catName}">${catName}</option>`; 
            if(fixSelect) fixSelect.innerHTML += `<option value="${catName}">${catName}</option>`; 
            if(listCat) listCat.innerHTML += `<option value="${catName}">${catName}</option>`;
        });
        renderExpCatList();
    } catch(e) { console.error(e); }
} 

function renderExpCatList() {
    const listEl = document.getElementById('expCatListDisplay'); if(!listEl) return;
    if(allExpCategories.length === 0) { listEl.innerHTML = '<p style="font-size:13px; color:var(--text-muted);">No categories.</p>'; return; }
    listEl.innerHTML = allExpCategories.map(c => `<span style="background:var(--border); padding:4px 8px; border-radius:4px; margin:2px; display:inline-block;">${c} <span onclick="deleteExpCategory('${c}')" style="cursor:pointer; color:#ef4444; font-weight:bold;">×</span></span>`).join('');
} 

window.addExpCategory = async function() {
    const name = document.getElementById('newExpCat').value.trim(); if(!name) return alert('Enter name');
    try { await setDoc(doc(db, 'expenseCategories', currentUserPharmacyId + '_' + name), { name, pharmacyId: currentUserPharmacyId }); document.getElementById('newExpCat').value = ''; loadExpCategories(); } catch(e) { alert(e.message); }
}; 

window.deleteExpCategory = async function(name) {
    if(!confirm('Delete this category?')) return;
    try { await deleteDoc(doc(db, 'expenseCategories', currentUserPharmacyId + '_' + name)); loadExpCategories(); } catch(e) { alert(e.message); }
}; 

async function loadBranches() {
    try {
        const snap = await getDocs(query(collection(db, 'branches'), where('pharmacyId', '==', currentUserPharmacyId)));
        allBranches = []; 
        snap.forEach(doc => {
            const bName = (doc.data().name || '').trim();
            if (bName && !allBranches.includes(bName)) allBranches.push(bName);
        });
        // Also ensure branches existing in medicines are available
        allMedicines.forEach(m => {
            const mb = (m.branch || '').trim();
            if (mb && mb !== 'all' && !allBranches.includes(mb)) allBranches.push(mb);
        });

        const switcher = document.getElementById('globalBranchSwitcher');
        if (switcher) {
            if (currentUserBranch && currentUserBranch !== 'all') {
                switcher.innerHTML = `<option value="${currentUserBranch}">${currentUserBranch}</option>`;
                switcher.value = currentUserBranch;
                switcher.disabled = true;
                activeBranch = currentUserBranch;
            } else {
                const prevVal = activeBranch || switcher.value || 'all';
                switcher.innerHTML = '<option value="all">All Branches</option>' + allBranches.map(b => `<option value="${b}">${b}</option>`).join('');
                switcher.value = (prevVal === 'all' || allBranches.includes(prevVal)) ? prevVal : 'all';
                activeBranch = switcher.value;
                switcher.disabled = false;
            }
            const badge = document.getElementById('globalBranchStatusBadge');
            if (badge) {
                if (activeBranch === 'all') {
                    badge.innerText = '🌍 Viewing All Branches';
                    badge.style.background = '#fef3c7';
                    badge.style.color = '#b45309';
                } else {
                    badge.innerText = `🏢 Active: ${activeBranch}`;
                    badge.style.background = 'rgba(16, 185, 129, 0.14)';
                    badge.style.color = '#059669';
                }
            }
        }

        const otherSelects = ['transferFromBranch', 'transferToBranch', 'empBranch'];
        otherSelects.forEach(id => {
            const sel = document.getElementById(id);
            if (!sel) return;
            const prev = sel.value;
            sel.innerHTML = (id === 'empBranch' ? '<option value="">-- Select Branch --</option>' : '<option value="all">All Branches</option>') +
                allBranches.map(b => `<option value="${b}">${b}</option>`).join('');
            if (prev && allBranches.includes(prev)) sel.value = prev;
        });

        const undoBtn = document.getElementById('btnUndoLastImport');
        if (undoBtn) {
            undoBtn.style.display = lastImportBatchId ? 'inline-block' : 'none';
        }

        renderBranchList();
    } catch(e) { console.error(e); }
} 

function renderBranchList() {
    const listEl = document.getElementById('branchListDisplay'); if(!listEl) return;
    if(allBranches.length === 0) { listEl.innerHTML = '<p style="font-size:13px; color:var(--text-muted);">No branches.</p>'; return; }
    listEl.innerHTML = allBranches.map(c => `<span style="background:var(--border); padding:4px 8px; border-radius:4px; margin:2px; display:inline-block;">${c} <span onclick="deleteBranch('${c}')" style="cursor:pointer; color:#ef4444; font-weight:bold;">×</span></span>`).join('');
} 

window.addBranch = async function() {
    if (window.currentUserPlan === 'basic') {
        showProPlanModal();
        return;
    }
    const name = document.getElementById('newBranch').value.trim(); if(!name) return alert('Enter branch name');
    try { await setDoc(doc(db, 'branches', currentUserPharmacyId + '_' + name), { name, pharmacyId: currentUserPharmacyId }); document.getElementById('newBranch').value = ''; loadBranches(); } catch(e) { alert(e.message); }
}; 

window.deleteBranch = async function(name) {
    if(!confirm('Delete this branch?')) return;
    try { await deleteDoc(doc(db, 'branches', currentUserPharmacyId + '_' + name)); loadBranches(); } catch(e) { alert(e.message); }
};

async function loadCustomers() {
    try {
        const snap = await getDocs(query(collection(db, 'customers'), where('pharmacyId', '==', currentUserPharmacyId)));
        allCustomers = [];
        const sel = document.getElementById('creditCustomerSelect'); if (sel) sel.innerHTML = '<option value="">-- Select Customer --</option>';
        const saleList = document.getElementById('saleCustomerList'); if (saleList) saleList.innerHTML = '';
        snap.forEach(doc => { const cName = doc.data().name; allCustomers.push(cName); if (sel) sel.innerHTML += `<option value="${cName}">${cName}</option>`; if (saleList) saleList.innerHTML += `<option value="${cName}">`; });
        renderCustomerList();
    } catch(e) { console.error(e); }
}

function renderCustomerList() {
    const listEl = document.getElementById('customerListDisplay'); if(!listEl) return;
    if(allCustomers.length === 0) { listEl.innerHTML = '<p style="font-size:13px; color:var(--text-muted);">No customers.</p>'; return; }
    listEl.innerHTML = allCustomers.map(c => `<span style="background:var(--border); padding:4px 8px; border-radius:4px; margin:2px; display:inline-block; cursor:pointer;" onclick="showCustomerProfile('${c}')">👤 ${c} <span onclick="event.stopPropagation(); deleteCustomer('${c}')" style="cursor:pointer; color:#ef4444; font-weight:bold; margin-left:4px;">×</span></span>`).join('');
}

window.addCustomer = async function() {
    const name = document.getElementById('newCustomer').value.trim(); if(!name) return alert('Enter customer name');
    try { await setDoc(doc(db, 'customers', currentUserPharmacyId + '_' + name), { name, pharmacyId: currentUserPharmacyId }); document.getElementById('newCustomer').value = ''; loadCustomers(); } catch(e) { alert(e.message); }
};

window.deleteCustomer = async function(name) {
    if(!confirm('Delete this customer?')) return;
    try { await deleteDoc(doc(db, 'customers', currentUserPharmacyId + '_' + name)); loadCustomers(); } catch(e) { alert(e.message); }
}; 

// ==========================================
// 💊 MEDICINE MANAGEMENT & CSV IMPORT
// ==========================================
let editingMedicineId = null;

window.renderMedList = function() {
    const tableBody = document.getElementById('medTableBody'); if(!tableBody) return;
    const searchVal = (document.getElementById('searchMedList')?.value || '').toLowerCase();
    const filterType = document.getElementById('filterTypeMed')?.value || 'all';
    const filterBranch = getSelectedBranch();
    const rowsPerPage = parseInt(document.getElementById('medRowsPerPage')?.value) || 10;

    let filtered = allMedicines.filter(m => {
        const matchSearch = (m.name || '').toLowerCase().includes(searchVal) || (m.batch || '').toLowerCase().includes(searchVal) || (m.category || '').toLowerCase().includes(searchVal) || (m.subcategory || '').toLowerCase().includes(searchVal) || (m.barcode || '').toLowerCase().includes(searchVal);
        const matchType = filterType === 'all' || m.type === filterType;
        const matchBranch = filterBranch === 'all' || m.branch === filterBranch;
        return matchSearch && matchType && matchBranch;
    });

    if(filtered.length === 0) { tableBody.innerHTML = '<tr><td colspan="12" style="text-align:center;">No records found.</td></tr>'; document.getElementById('medPageInfo').innerText = `Page 1 of 1`; return; }
    const totalPages = Math.ceil(filtered.length / rowsPerPage);
    if(medPage > totalPages) medPage = totalPages;
    if(medPage < 1) medPage = 1;
    const start = (medPage - 1) * rowsPerPage;
    const paginated = filtered.slice(start, start + rowsPerPage);

    let html = '';
    const typeIcons = {
        medicine: '💊 Med', cosmetic: '🧴 Cosm', medical_equipment: '🩺 Equip',
        supplements: '🧪 Supp', baby_care: '👶 Baby', home_personal_care: '🏠 Home'
    };

    paginated.forEach(m => {
        const typeBadge = typeIcons[m.type] || '💊 Med';
        const isLow = (Number(m.quantity) || 0) <= lowStockThreshold;
        const cost = Number(m.cost);
        const price = Number(m.price) || 0;
        html += `<tr style="${isLow ? 'background:rgba(239,68,68,0.05);' : ''}">
            <td><strong>${m.branch || 'Main'}</strong></td>
            <td>${typeBadge}</td><td>${m.category || '-'}</td><td>${m.subcategory || '-'}</td>
            <td><strong>${m.name}</strong> ${m.barcode ? `<br><small style="color:#6b7280;">📷 ${m.barcode}</small>` : ''}</td>
            <td>${m.batch || '-'}</td><td>${m.expiry || '-'}</td><td>${m.supplier || '-'}</td>
            <td>${!isNaN(cost) && m.cost !== undefined && m.cost !== '' ? cost.toFixed(2) : '-'}</td>
            <td><strong style="color:#10b981;">${price.toFixed(2)}</strong></td>
            <td style="${isLow ? 'color:#ef4444; font-weight:bold;' : ''}">${m.quantity}</td>
            <td style="white-space:nowrap;">
                <button class="action-btn btn-edit" onclick="editMedicine('${m.id}')">✏️ Edit</button>
                <button class="action-btn btn-delete" onclick="deleteMed('${m.id}', '${m.name}')">🗑️ Delete</button>
            </td>
        </tr>`;
    });
    tableBody.innerHTML = html;
    document.getElementById('medPageInfo').innerText = `Page ${medPage} of ${totalPages}`;
    document.getElementById('btnPrevMed').disabled = medPage === 1;
    document.getElementById('btnNextMed').disabled = medPage === totalPages;
};

window.changeMedPage = function(dir) { medPage += dir; renderMedList(); };

window.editMedicine = function(id) {
    const med = allMedicines.find(m => m.id === id);
    if (!med) return;

    editingMedicineId = id;

    const medMenuLabel = document.querySelector('#menu_med .sub-menu label:nth-child(2)') || null;
    switchPage('panel1', 'sub1_2', medMenuLabel);

    document.getElementById('medType').value = med.type || 'medicine';
    onMedTypeChange();

    if (med.branch && currentUserBranch === 'all' && getSelectedBranch() !== med.branch) {
        const switcher = document.getElementById('globalBranchSwitcher');
        if (switcher && Array.from(switcher.options).some(o => o.value === med.branch)) {
            switcher.value = med.branch;
            onGlobalBranchChange(med.branch);
        }
    }

    document.getElementById('medCategory').value = med.category || '';
    loadSubcategoriesForSelectedCategory();
    document.getElementById('medSubcategory').value = med.subcategory || '';
    document.getElementById('medName').value = med.name || '';
    document.getElementById('medBarcode').value = med.barcode || '';
    document.getElementById('medBatch').value = med.batch && med.batch !== '-' ? med.batch : '';
    document.getElementById('medExpiry').value = med.expiry && med.expiry !== '-' ? med.expiry : '';
    document.getElementById('medSupplier').value = med.supplier && med.supplier !== '-' ? med.supplier : '';
    document.getElementById('medCost').value = med.cost ?? '';
    document.getElementById('medPrice').value = med.price ?? '';
    document.getElementById('medQty').value = med.quantity ?? '';

    const saveBtn = document.getElementById('btnSaveMed');
    if (saveBtn) saveBtn.innerText = '💾 Update Medicine';

    const addMedSection = document.getElementById('sub1_2');
    if (addMedSection) addMedSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

window.addMedicine = async function() {
    const branch = requireSpecificBranch('መድኃኒት ለመመዝገብ');
    if (!branch) return;
    const type = document.getElementById('medType').value;
    const category = document.getElementById('medCategory').value.trim();
    const subcategory = document.getElementById('medSubcategory').value.trim();
    const name = document.getElementById('medName').value.trim();
    const barcode = document.getElementById('medBarcode').value.trim();
    const cost = parseFloat(document.getElementById('medCost').value) || 0;
    const price = parseFloat(document.getElementById('medPrice').value);
    const qty = parseInt(document.getElementById('medQty').value);
    
    let batch = document.getElementById('medBatch').value.trim() || '-';
    let expiry = document.getElementById('medExpiry').value || '-';
    let supplier = document.getElementById('medSupplier').value.trim() || '-';

    if(!name || isNaN(price) || isNaN(qty)) { alert('Please enter Name, Sell Price, and Qty'); return; }
    if (type === 'medicine') { 
        if(!batch || batch === '-' || !expiry || expiry === '-') { alert('Batch and Expiry are required for Medicine'); return; }
    }

    const saveBtn = document.getElementById('btnSaveMed');
    if (saveBtn) {
        if (saveBtn.disabled) return;
        saveBtn.disabled = true;
        saveBtn.innerText = '⏳ እየተመዘገበ ነው...';
    }

    try {
        if (editingMedicineId) {
            await updateDoc(doc(db, 'medicines', editingMedicineId), {
                type, branch, category, subcategory, name, barcode,
                batch, expiry, supplier, cost, price, quantity: qty
            });
            logActivity(`updated item: ${name} (Qty: ${qty}, Price: ${price})`);
            alert('✅ መድኃኒቱ በተሳካ ሁኔታ ተሻሽሏል!');
            editingMedicineId = null;
        } else {
            const existingMed = allMedicines.find(m => 
                m.name.toLowerCase() === name.toLowerCase() && 
                m.batch.toLowerCase() === batch.toLowerCase() && 
                m.branch === branch
            );

            if (existingMed) {
                await updateDoc(doc(db, 'medicines', existingMed.id), {
                    quantity: increment(qty),
                    cost: cost,
                    price: price,
                    expiry: expiry !== '-' ? expiry : existingMed.expiry,
                    supplier: supplier !== '-' ? supplier : existingMed.supplier,
                    barcode: barcode || existingMed.barcode
                });
                await addDoc(collection(db, 'purchaseHistory'), {
                    medicineId: existingMed.id, name, batch, branch, supplier,
                    addedQty: qty, cost, price, date: new Date().toISOString().split('T')[0],
                    createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId, type: 'Restock'
                });
                logActivity(`restocked ${name} (+${qty} units, Batch: ${batch})`);
                alert(`✅ "${name}" አስቀድሞ ስለነበረ ብዛቱ በ +${qty} ተጨምሯል!`);
            } else {
                const newMedRef = await addDoc(collection(db, 'medicines'), { 
                    type, category, subcategory, name, barcode, batch, expiry, supplier, 
                    cost, price, quantity: qty, branch, createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId 
                });
                await addDoc(collection(db, 'purchaseHistory'), {
                    medicineId: newMedRef.id, name, batch, branch, supplier,
                    addedQty: qty, cost, price, date: new Date().toISOString().split('T')[0],
                    createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId, type: 'New Entry'
                });
                logActivity(`added new item: ${name} (${qty} units)`); 
                alert('✅ Saved!'); 
            }
        }

        if (category && !allCategories.includes(category)) {
            await setDoc(doc(db, 'categories', currentUserPharmacyId + '_' + category), { name: category, pharmacyId: currentUserPharmacyId });
            loadCategories();
        }

        ['medName','medBarcode','medBatch','medExpiry','medSupplier','medCost','medPrice','medQty'].forEach(id => {
            const el = document.getElementById(id);
            if(el) el.value = '';
        });
    } catch(e) { alert('Error: ' + e.message); }
    finally {
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerText = '💾 Save Medicine';
        }
    }
};

window.deleteMed = async function(id, name) {
    if(!confirm('Delete this item?')) return;
    try { await deleteDoc(doc(db, 'medicines', id)); logActivity(`deleted item: ${name}`); } catch(e) { alert(e.message); }
}; 

window.importCSV = function() {
    const fileInput = document.getElementById('csvFileInput');
    if (!fileInput.files.length) { alert('Please select an Excel (.xlsx/.xls) or CSV file first.'); return; }
    const file = fileInput.files[0];
    const selectedGlobalBranch = getSelectedBranch();
    const reader = new FileReader();

    function normalizeType(rawType) {
        const t = String(rawType || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const map = {
            'medicine': 'medicine',
            'medicines': 'medicine',
            'cosmetic': 'cosmetic',
            'cosmetics': 'cosmetic',
            'medical equipment': 'medical_equipment',
            'medical_equipment': 'medical_equipment',
            'equipment': 'medical_equipment',
            'supplements': 'supplements',
            'supplement': 'supplements',
            'baby care': 'baby_care',
            'baby_care': 'baby_care',
            'home & personal care': 'home_personal_care',
            'home personal care': 'home_personal_care',
            'home_personal_care': 'home_personal_care'
        };
        return map[t] || t || 'medicine';
    }

    function formatExcelDate(val) {
        if (val === null || val === undefined || val === '') return '-';
        if (typeof val === 'number' && val > 20000 && val < 90000) {
            const utcDays = Math.floor(val - 25569);
            const dateObj = new Date(utcDays * 86400 * 1000);
            if (!isNaN(dateObj.getTime())) {
                return dateObj.toISOString().split('T')[0];
            }
        }
        const str = String(val).trim();
        return str || '-';
    }

    function findColIndex(headers, aliases, fallbackIdx) {
        for (let i = 0; i < headers.length; i++) {
            const h = headers[i];
            if (aliases.includes(h)) return i;
        }
        return fallbackIdx;
    }

    reader.onload = async function(e) {
        try {
            let rows = [];
            if (typeof XLSX !== 'undefined') {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
            } else {
                const text = new TextDecoder('utf-8').decode(e.target.result);
                rows = text.split(/\r?\n/).map(row => row.split(','));
            }

            rows = rows.filter(r => Array.isArray(r) && r.some(cell => String(cell).trim() !== ''));
            if (rows.length < 2) { alert('File is empty or has no data rows.'); return; }

            const headers = rows[0].map(h => String(h || '').trim().toLowerCase().replace(/[_-]+/g, ' '));
            const hasBranchHeader = headers.some(h => ['branch', 'branch name'].includes(h));
            const idxBranch   = findColIndex(headers, ['branch', 'branch name'], 0);
            const idxType     = findColIndex(headers, ['type', 'item type', 'product type'], 1);
            const idxCategory = findColIndex(headers, ['category', 'cat'], 2);
            const idxSubcat   = findColIndex(headers, ['subcategory', 'sub category', 'sub cat'], 3);
            const idxName     = findColIndex(headers, ['item name', 'name', 'medicine name', 'product name', 'item'], 4);
            const idxBatch    = findColIndex(headers, ['batch', 'batch no', 'batch number'], 5);
            const idxExpiry   = findColIndex(headers, ['expiry', 'exp date', 'expiry date', 'exp'], 6);
            const idxSupplier = findColIndex(headers, ['supplier', 'vendor'], 7);
            const idxCost     = findColIndex(headers, ['cost', 'purchase price', 'buy price', 'cost price'], 8);
            const idxPrice    = findColIndex(headers, ['price', 'sell price', 'selling price', 'sale price'], 9);
            const idxQty      = findColIndex(headers, ['qty', 'quantity', 'stock', 'count'], 10);

            if (selectedGlobalBranch === 'all' && !hasBranchHeader) {
                alert('⚠️ አሁን "All Branches" ተመርጧል፤ በ Excel ፋይሉ ውስጥ ደግሞ የ "Branch" አምድ አልተገኘም!\nእባክህ ከላይ ካለው Branch Switcher ውስጥ ቅርንጫፍ ምረጥ ወይም በ Excel ፋይሉ ውስጥ Branch አምድ አካትት።');
                return;
            }

            const validItems = [];
            let errorCount = 0;
            let missingRowBranchCount = 0;

            for (let i = 1; i < rows.length; i++) {
                const row = rows[i];
                const name = String(row[idxName] ?? '').trim();
                if (!name) { errorCount++; continue; }

                const excelBranch = hasBranchHeader ? String(row[idxBranch] ?? '').trim() : '';
                let branch = '';
                if (selectedGlobalBranch !== 'all') {
                    branch = selectedGlobalBranch;
                } else {
                    if (!excelBranch) {
                        missingRowBranchCount++;
                        errorCount++;
                        continue;
                    }
                    branch = excelBranch;
                }

                const type = normalizeType(row[idxType]);
                const category = String(row[idxCategory] ?? '').trim() || 'Uncategorized';
                const subcategory = String(row[idxSubcat] ?? '').trim();
                const medBatch = String(row[idxBatch] ?? '').trim() || '-';
                const medExpiry = formatExcelDate(row[idxExpiry]);
                const medSupplier = String(row[idxSupplier] ?? '').trim() || '-';

                const cost = parseFloat(String(row[idxCost] ?? '0').replace(/,/g, '')) || 0;
                const price = parseFloat(String(row[idxPrice] ?? '0').replace(/,/g, '')) || 0;
                const qty = parseInt(String(row[idxQty] ?? '0').replace(/,/g, ''), 10) || 0;

                if (price <= 0 || qty <= 0) { errorCount++; continue; }

                validItems.push({
                    branch, type, category, subcategory, name,
                    batch: medBatch, expiry: medExpiry, supplier: medSupplier,
                    cost, price, quantity: qty
                });
            }

            if (validItems.length === 0) {
                alert(`⚠️ ምንም የሚገባ ትክክለኛ መረጃ አልተገኘም (Skipped: ${errorCount} rows).` + (missingRowBranchCount > 0 ? `\n(${missingRowBranchCount} ረድፎች Branch ስለሌላቸው ተዘለዋል)` : ''));
                return;
            }

            const targetBranches = [...new Set(validItems.map(x => x.branch))];
            const confirmMsg = `📋 የ Excel Import ማረጋገጫ፦\n• የሚገቡ ዕቃዎች: ${validItems.length}\n• ቅርንጫፍ (Branch): ${targetBranches.join(', ')}\n• የተዘለሉ (Skipped): ${errorCount}\n\nመቀጠል ትፈልጋለህ?`;
            if (!confirm(confirmMsg)) return;

            const importBatchId = 'imp_' + Date.now();
            let successCount = 0;
            let batch = writeBatch(db);
            let batchCount = 0;

            for (const item of validItems) {
                const newDocRef = doc(collection(db, 'medicines'));
                batch.set(newDocRef, {
                    ...item,
                    importBatchId: importBatchId,
                    createdAt: serverTimestamp(),
                    pharmacyId: currentUserPharmacyId
                });
                batchCount++;
                successCount++;
                if (batchCount === 450) {
                    await batch.commit();
                    batch = writeBatch(db);
                    batchCount = 0;
                }
            }
            if (batchCount > 0) await batch.commit();

            lastImportBatchId = importBatchId;
            try { localStorage.setItem('hanitech_last_import_batch', importBatchId); } catch (err) {}
            const undoBtn = document.getElementById('btnUndoLastImport');
            if (undoBtn) undoBtn.style.display = 'inline-block';

            loadBranches();
            logActivity(`imported ${successCount} items via Excel/CSV (${targetBranches.join(', ')})`);
            alert(`✅ Import ተጠናቋል!\n• የገቡ ዕቃዎች: ${successCount}\n• ቅርንጫፍ: ${targetBranches.join(', ')}\n• የተዘለሉ: ${errorCount}\n\n(ስህተት ካለ "Undo Last Import" በመጫን መመለስ ትችላለህ)`);
            fileInput.value = '';
        } catch (err) {
            console.error('Import error:', err);
            alert('❌ Error reading file: ' + err.message);
        }
    };
    reader.readAsArrayBuffer(file);
};

window.undoLastImport = async function() {
    if (!lastImportBatchId) {
        alert('⚠️ የሚመለስ የቅርብ ጊዜ Excel Import የለም።');
        return;
    }
    const itemsToUndo = allMedicines.filter(m => m.importBatchId === lastImportBatchId);
    if (itemsToUndo.length === 0) {
        alert('⚠️ በመጨረሻው Import የገቡ ዕቃዎች አልተገኙም (ወይም ቀድሞ ተሰርዘዋል)።');
        lastImportBatchId = '';
        try { localStorage.removeItem('hanitech_last_import_batch'); } catch (e) {}
        const undoBtn = document.getElementById('btnUndoLastImport');
        if (undoBtn) undoBtn.style.display = 'none';
        return;
    }

    const soldAny = itemsToUndo.some(m => allSales.some(s => s.medicineId === m.id));
    const warnMsg = soldAny
        ? `🚨 ማስጠንቀቂያ: በመጨረሻው Import ከገቡት ${itemsToUndo.length} ዕቃዎች ውስጥ አንዳንዶቹ ላይ ሽያጭ ተመዝግቧል!\nቢሆንም ሁሉንም ${itemsToUndo.length} ዕቃዎች ከክምችት ማጥፋት ትፈልጋለህ?`
        : `↩️ የመጨረሻውን Excel Import መመለስ (Undo) ትፈልጋለህ?\nበዚህ Import የገቡ ${itemsToUndo.length} ዕቃዎች ይሰረዛሉ።`;

    if (!confirm(warnMsg)) return;

    try {
        let batch = writeBatch(db);
        let count = 0;
        for (const item of itemsToUndo) {
            batch.delete(doc(db, 'medicines', item.id));
            count++;
            if (count === 450) {
                await batch.commit();
                batch = writeBatch(db);
                count = 0;
            }
        }
        if (count > 0) await batch.commit();

        logActivity(`undid last Excel import (${itemsToUndo.length} items removed)`);
        lastImportBatchId = '';
        try { localStorage.removeItem('hanitech_last_import_batch'); } catch (e) {}
        const undoBtn = document.getElementById('btnUndoLastImport');
        if (undoBtn) undoBtn.style.display = 'none';
        alert(`✅ የመጨረሻው Import ተመልሷል (${itemsToUndo.length} ዕቃዎች ተሰርዘዋል)።`);
    } catch (e) {
        alert('❌ Undo failed: ' + e.message);
    }
};

// ==========================================
// 🛒 SALES & POS SYSTEM
// ==========================================
let posPage = 1;

window.renderSellProducts = function() {
    const grid = document.getElementById('sellProductList'); 
    const catContainer = document.getElementById('categoryFilters');
    if(!grid || !catContainer) return;

    const selectedBranch = getSelectedBranch();
    const searchVal = (document.getElementById('searchSellInput')?.value || '').toLowerCase();
    
    let catsHtml = `<button class="btn ${currentCategoryFilter === 'all' ? 'btn-warning' : 'btn-outline'}" style="width:auto; margin-top:0; padding:6px 14px; font-size:12px; white-space:nowrap;" onclick="posPage=1; filterPosCategory('all')">All</button>`;
    allCategories.forEach(c => {
        const safeCat = String(c).replace(/'/g, "\\'"); catsHtml += `<button class="btn ${currentCategoryFilter === c ? 'btn-warning' : 'btn-outline'}" style="width:auto; margin-top:0; padding:6px 14px; font-size:12px; white-space:nowrap;" onclick="posPage=1; filterPosCategory('${safeCat}')">${c}</button>`;
    });
    catContainer.innerHTML = catsHtml;

    let filtered = allMedicines.filter(m => {
        const matchBranch = selectedBranch === 'all' || m.branch === selectedBranch;
        const matchSearch = (m.name || '').toLowerCase().includes(searchVal) || 
                            (m.batch || '').toLowerCase().includes(searchVal) ||
                            (m.barcode || '').toLowerCase().includes(searchVal);
        const matchCat = currentCategoryFilter === 'all' || m.category === currentCategoryFilter;
        return matchBranch && matchSearch && matchCat;
    });

    const isMobile = window.innerWidth <= 768;
    const itemsPerPage = isMobile ? 6 : 12; 
    const totalPages = Math.ceil(filtered.length / itemsPerPage) || 1;
    
    if (posPage > totalPages) posPage = totalPages;
    if (posPage < 1) posPage = 1;

    const startIndex = (posPage - 1) * itemsPerPage;
    const paginatedItems = filtered.slice(startIndex, startIndex + itemsPerPage);

    const pageInfoEl = document.getElementById('posPageInfo');
    const prevBtn = document.getElementById('btnPrevPos');
    const nextBtn = document.getElementById('btnNextPos');
    if (pageInfoEl) pageInfoEl.innerText = `Page ${posPage} of ${totalPages} (${filtered.length} items)`;
    if (prevBtn) prevBtn.disabled = posPage === 1;
    if (nextBtn) nextBtn.disabled = posPage === totalPages;

    if(paginatedItems.length === 0) { 
        grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:40px; color:var(--text-muted);">No products found for the selected branch.</div>'; 
        return; 
    }

    let html = '';
    paginatedItems.forEach(m => {
        const isOut = (Number(m.quantity) || 0) <= 0;
        const isLow = (Number(m.quantity) || 0) <= lowStockThreshold && !isOut;
        const price = Number(m.price) || 0;
        html += `<div class="product-card" style="${isOut ? 'opacity:0.5; pointer-events:none;' : ''}" onclick="addToCart('${m.id}', 1)">
            <div>
                <div class="p-name">${m.name}</div>
                <div class="p-meta">${m.branch || 'Main'} | Batch: ${m.batch || '-'}</div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
                <div class="p-price">${price.toFixed(2)}</div>
                <div style="font-size:11px; font-weight:700; padding:2px 6px; border-radius:4px; ${isOut ? 'background:rgba(239,68,68,0.1); color:#ef4444;' : (isLow ? 'background:rgba(245,158,11,0.1); color:#f59e0b;' : 'background:rgba(16,185,129,0.1); color:#10b981;')}">${isOut ? 'Out' : m.quantity + ' left'}</div>
            </div>
        </div>`;
    });
    grid.innerHTML = html;
};

window.changePosPage = function(dir) { posPage += dir; renderSellProducts(); };
window.filterPosCategory = function(cat) { currentCategoryFilter = cat; renderSellProducts(); };

window.addToCart = function(medId, qtyToAdd) {
    const med = allMedicines.find(m => m.id === medId); if(!med || med.quantity <= 0) return;
    const existing = cart.find(c => c.id === medId);
    if(existing) {
        if(existing.qty + qtyToAdd > med.quantity) { alert('Not enough stock available!'); return; }
        existing.qty += qtyToAdd;
    } else {
        cart.push({ id: med.id, name: med.name, price: med.price, cost: med.cost || 0, qty: qtyToAdd, maxQty: med.quantity, batch: med.batch, category: med.category, type: med.type, branch: med.branch });
    }
    renderCart();
};

window.updateCartQty = function(medId, change) {
    const item = cart.find(c => c.id === medId); if(!item) return;
    const newQty = item.qty + change;
    if(newQty <= 0) { removeFromCart(medId); return; }
    if(newQty > item.maxQty) { alert('Cannot exceed available stock (' + item.maxQty + ')'); return; }
    item.qty = newQty; renderCart();
};

window.removeFromCart = function(medId) { cart = cart.filter(c => c.id !== medId); renderCart(); };
window.clearCart = function() { cart = []; renderCart(); };

window.renderCart = function() {
    const listEl = document.getElementById('cartList'); const totalEl = document.getElementById('cartTotal');
    if(!listEl || !totalEl) return;
    if(cart.length === 0) { listEl.innerHTML = '<div style="text-align:center; padding:40px 20px; color:var(--text-muted);">🛒 Cart is empty.<br><small>Click products on the right to add.</small></div>'; totalEl.innerText = '0.00 ETB'; return; }
    let html = ''; let total = 0;
    cart.forEach(item => {
        const lineTotal = item.price * item.qty; total += lineTotal;
        html += `<div class="cart-item"><div class="ci-info"><div class="ci-name">${item.name}</div><div class="ci-price">${item.price.toFixed(2)} × ${item.qty}</div></div><div class="ci-qty"><button onclick="updateCartQty('${item.id}', -1)">-</button><span style="font-weight:700; min-width:20px; text-align:center;">${item.qty}</span><button onclick="updateCartQty('${item.id}', 1)">+</button></div><div class="ci-total">${lineTotal.toFixed(2)}</div><div class="ci-del" onclick="removeFromCart('${item.id}')">×</div></div>`;
    });
    listEl.innerHTML = html; totalEl.innerText = `${total.toFixed(2)} ETB`;
};

window.toggleCreditFields = function() {
    const method = document.getElementById('sellPaymentMethod').value;
    document.getElementById('creditFields').style.display = method === 'credit' ? 'block' : 'none';
};

window.completeSale = async function(event) {
    if(cart.length === 0) { alert('Cart is empty!'); return; }
    const branch = requireSpecificBranch('ሽያጭ ለመመዝገብ');
    if (!branch) return;
    const date = document.getElementById('sellDate').value;
    const paymentMethod = document.getElementById('sellPaymentMethod').value; 
    const receipt = document.getElementById('sellReceipt').value.trim();
    const customer = paymentMethod === 'credit' ? document.getElementById('sellCreditCustomer').value.trim() : 'Walk-in';
    const partialPaid = paymentMethod === 'credit' ? (parseFloat(document.getElementById('sellCreditPaid').value) || 0) : 0;

    if(!date) { alert('Please select a date'); return; }
    if(paymentMethod === 'credit' && !customer) { alert('Please enter a customer name for credit sale'); return; }

    const btn = (event && event.target) || document.querySelector('#sub2_1 .btn-success');
    if (btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.innerText = '⏳ በመመዝገብ ላይ...';
    }

    try {
        let totalCartAmount = cart.reduce((sum, i) => sum + (i.price * i.qty), 0);
        let remainingPartial = partialPaid;
        let lastSaleId = null;

        for(let item of cart) {
            const lineTotal = item.price * item.qty;
            let paidForThisItem = lineTotal;
            if (paymentMethod === 'credit') {
                if (remainingPartial >= lineTotal) { paidForThisItem = lineTotal; remainingPartial -= lineTotal; } 
                else { paidForThisItem = remainingPartial; remainingPartial = 0; }
            }
            const saleDocRef = await addDoc(collection(db, 'sales'), {
                medicineId: item.id, medicineName: item.name, batch: item.batch || '-', category: item.category || '', type: item.type || 'medicine',
                quantity: item.qty, price: item.price, cost: item.cost || 0, total: lineTotal,
                paidAmount: paidForThisItem, paymentMethod: paymentMethod, customer: customer,
                date: date, branch: branch, receipt: receipt, createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId
            });
            lastSaleId = saleDocRef.id;
            await updateDoc(doc(db, 'medicines', item.id), { quantity: increment(-item.qty) });
        }

        if (paymentMethod === 'credit' && customer && !allCustomers.includes(customer)) {
            await setDoc(doc(db, 'customers', currentUserPharmacyId + '_' + customer), { name: customer, pharmacyId: currentUserPharmacyId });
            loadCustomers();
        }

        logActivity(`completed sale of ${cart.length} items (Total: ${totalCartAmount.toFixed(2)} ETB)`);
        clearCart(); 
        document.getElementById('sellReceipt').value = '';
        document.getElementById('sellCreditCustomer').value = '';
        document.getElementById('sellCreditPaid').value = '';
        
        if(confirm('✅ Sale completed successfully!\nDo you want to print a receipt?')) {
            if(lastSaleId) printReceipt(lastSaleId);
        }
    } catch(e) { alert('Error completing sale: ' + e.message); }
    finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = '💸 Complete Sale';
        }
    }
};

// ==========================================
// ⚡ QUICK SALE & BULK ENTRY
// ==========================================
window.addQuickSale = async function(event) {
    const branch = requireSpecificBranch('ፈጣን ሽያጭ ለመመዝገብ');
    if (!branch) return;
    const type = document.getElementById('quickType').value;
    const date = document.getElementById('quickDate').value;
    const amount = parseFloat(document.getElementById('quickAmount').value);

    if(!date || isNaN(amount) || amount <= 0) { alert('Please enter valid date and amount'); return; }

    const btn = (event && event.target) || document.querySelector('#sub2_2 .btn-success');
    if (btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.innerText = '⏳ እየተመዘገበ ነው...';
    }

    try {
        await addDoc(collection(db, 'quickSales'), { type, branch, date, amount, createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId });
        logActivity(`added quick sale: ${amount.toFixed(2)} ETB (${type})`);
        alert('✅ Quick Sale Added!');
        document.getElementById('quickAmount').value = '';
    } catch(e) { alert('Error: ' + e.message); }
    finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = '+ Add Income';
        }
    }
};

window.addBulkRow = function() {
    const container = document.getElementById('bulkEntryRows');
    const rowId = 'bulk_' + Date.now() + Math.floor(Math.random() * 100);
    
    const datalist = document.getElementById('bulkMedList');
    if (datalist && datalist.innerHTML === '') {
        let optionsHtml = '';
        const curB = getSelectedBranch();
        allMedicines.forEach(m => {
            if (m.quantity > 0 && (curB === 'all' || m.branch === curB)) {
                optionsHtml += `<option value="${m.name}" data-id="${m.id}" data-price="${m.price}" data-qty="${m.quantity}">Batch: ${m.batch || '-'} | Price: ${m.price} ETB | Stock: ${m.quantity}</option>`;
            }
        });
        datalist.innerHTML = optionsHtml;
    }

    const rowHtml = `
        <div id="${rowId}" class="bulk-sale-row" style="display:flex; gap:10px; margin-bottom:8px; align-items:center; flex-wrap:wrap; background:var(--card-bg); padding:8px; border-radius:8px; border:1px solid var(--border);">
            <input type="text" list="bulkMedList" class="bulk-med-input" placeholder="🔍 Search Medicine..." oninput="onBulkMedSelect(this)" style="flex:2; min-width:160px; padding:8px;">
            <input type="hidden" class="bulk-med-id">
            <input type="number" class="bulk-qty-input" placeholder="Qty" value="1" min="1" oninput="onBulkQtyChange(this)" style="width:70px; padding:8px; text-align:center;">
            <input type="number" class="bulk-price-input" placeholder="Price" oninput="onBulkQtyChange(this)" style="width:90px; padding:8px;">
            <input type="number" class="bulk-total-input" placeholder="Total" readonly style="width:100px; padding:8px; background:var(--bg); font-weight:bold; color:#10b981;">
            <button type="button" class="btn btn-danger" style="width:auto; margin-top:0; padding:8px 12px;" onclick="document.getElementById('${rowId}').remove()">×</button>
        </div>
    `;
    container.insertAdjacentHTML('beforeend', rowHtml);
};

window.onBulkMedSelect = function(inputEl) {
    const row = inputEl.closest('.bulk-sale-row');
    const val = inputEl.value.trim();
    const curB = getSelectedBranch();
    const med = allMedicines.find(m => m.name.toLowerCase() === val.toLowerCase() && m.quantity > 0 && (curB === 'all' || m.branch === curB));
    
    if (med) {
        row.querySelector('.bulk-med-id').value = med.id;
        row.querySelector('.bulk-price-input').value = med.price;
        const qty = parseInt(row.querySelector('.bulk-qty-input').value) || 1;
        row.querySelector('.bulk-total-input').value = (med.price * qty).toFixed(2);
    } else {
        row.querySelector('.bulk-med-id').value = '';
    }
};

window.onBulkQtyChange = function(inputEl) {
    const row = inputEl.closest('.bulk-sale-row');
    const qty = parseFloat(row.querySelector('.bulk-qty-input').value) || 0;
    const price = parseFloat(row.querySelector('.bulk-price-input').value) || 0;
    row.querySelector('.bulk-total-input').value = (qty * price).toFixed(2);
};

window.saveBulkSales = async function(event) {
    const branch = requireSpecificBranch('ሽያጭ ለመመዝገብ');
    if (!branch) return;
    const date = document.getElementById('quickBulkDate').value;
    const rows = document.querySelectorAll('#bulkEntryRows .bulk-sale-row');
    
    if(!date) { alert('Please select date'); return; }
    if(rows.length === 0) { alert('Please add at least one row'); return; }

    const btn = (event && event.target) || document.querySelector('#sub2_2 .btn-warning');
    if (btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.innerText = '⏳ በመመዝገብ ላይ...';
    }

    try {
        let count = 0; let grandTotal = 0;
        for(let row of rows) {
            const medId = row.querySelector('.bulk-med-id').value;
            const medName = row.querySelector('.bulk-med-input').value.trim();
            const qty = parseInt(row.querySelector('.bulk-qty-input').value) || 0;
            const price = parseFloat(row.querySelector('.bulk-price-input').value) || 0;
            const total = qty * price;

            if (medName && qty > 0 && total > 0) {
                if (medId) {
                    const med = allMedicines.find(m => m.id === medId);
                    if (med && med.quantity < qty) {
                        alert(`⚠️ ለ "${med.name}" በቂ ክምችት የለም! (ያለው: ${med.quantity})`);
                        continue;
                    }
                    await addDoc(collection(db, 'sales'), {
                        medicineId: medId, medicineName: medName, batch: med ? (med.batch || '-') : '-',
                        category: med ? (med.category || '') : '', type: med ? (med.type || 'medicine') : 'medicine',
                        quantity: qty, price: price, cost: med ? (med.cost || 0) : 0, total: total,
                        paidAmount: total, paymentMethod: 'cash', customer: 'Walk-in',
                        date: date, branch: branch, receipt: 'Bulk', createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId
                    });
                    await updateDoc(doc(db, 'medicines', medId), { quantity: increment(-qty) });
                } else {
                    await addDoc(collection(db, 'quickSales'), { 
                        type: 'medicine', branch, date, amount: total, note: `${medName} (${qty}x)`,
                        createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId 
                    });
                }
                count++;
                grandTotal += total;
            }
        }
        if(count > 0) {
            logActivity(`added ${count} bulk sales (Total: ${grandTotal.toFixed(2)} ETB)`);
            alert(`✅ ${count} ሽያጮች በተሳካ ሁኔታ ተመዝግበዋል! (ጠቅላላ: ${grandTotal.toFixed(2)} ETB)`);
            document.getElementById('bulkEntryRows').innerHTML = '';
        } else { 
            alert('⚠️ እባክህ ትክክለኛ መድኃኒት እና ብዛት ሙላ።'); 
        }
    } catch(e) { alert('Error: ' + e.message); }
    finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = 'Save All Sales';
        }
    }
};

// ==========================================
// 📜 SALES HISTORY
// ==========================================
window.renderSalesHistory = function() {
    const listEl = document.getElementById('salesHistoryList'); if(!listEl) return;
    const typeFilter = document.getElementById('filterSalesHistory')?.value || 'all';
    const branchFilter = getSelectedBranch();
    const startDate = document.getElementById('filterStartDate')?.value;
    const endDate = document.getElementById('filterEndDate')?.value;
    const rowsPerPage = parseInt(document.getElementById('salesHistRowsPerPage')?.value) || 10;

    let combined = [];
    if(typeFilter === 'all' || typeFilter === 'detail') {
        allSales.forEach(s => combined.push({ id: s.id, saleType: 'detail', date: s.date, branch: s.branch, item: `${s.medicineName} (${s.quantity}x)`, payment: s.paymentMethod, amount: s.total, customer: s.customer, raw: s }));
    }
    if(typeFilter === 'all' || typeFilter === 'quick') {
        allQuickSales.forEach(q => combined.push({ id: q.id, saleType: 'quick', date: q.date, branch: q.branch, item: `Quick Sale (${q.type})`, payment: 'cash', amount: q.amount, customer: '-', raw: q }));
    }

    combined = combined.filter(c => {
        if(branchFilter !== 'all' && c.branch !== branchFilter) return false;
        if(startDate && c.date < startDate) return false;
        if(endDate && c.date > endDate) return false;
        return true;
    });

    combined.sort((a,b) => new Date(b.date) - new Date(a.date));

    if(combined.length === 0) { listEl.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-muted);">No sales records found.</p>'; document.getElementById('salesHistPageInfo').innerText = `Page 1 of 1`; return; }

    const totalPages = Math.ceil(combined.length / rowsPerPage);
    if(salesHistPage > totalPages) salesHistPage = totalPages;
    if(salesHistPage < 1) salesHistPage = 1;
    const start = (salesHistPage - 1) * rowsPerPage;
    const paginated = combined.slice(start, start + rowsPerPage);

    let html = `<div style="overflow-x:auto;"><table class="data-table"><thead><tr><th>Date</th><th>Branch</th><th>Type</th><th>Item / Description</th><th>Payment</th><th>Customer</th><th>Amount</th><th>Action</th></tr></thead><tbody>`;
    paginated.forEach(c => {
        const typeBadge = c.saleType === 'detail' ? '<span style="background:rgba(16,185,129,0.1); color:#10b981; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">Detail</span>' : '<span style="background:rgba(59,130,246,0.1); color:#3b82f6; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">Quick</span>';
        html += `<tr>
            <td>${c.date}</td><td>${c.branch || 'Main'}</td><td>${typeBadge}</td>
            <td><strong>${c.item}</strong></td><td style="text-transform:capitalize;">${c.payment}</td>
            <td>${c.customer !== '-' ? `<a href="javascript:void(0)" onclick="showCustomerProfile('${c.customer}')" style="color:#3b82f6; text-decoration:underline;">${c.customer}</a>` : '-'}</td>
            <td><strong style="color:#10b981;">${c.amount.toFixed(2)}</strong></td>
            <td>
                ${c.saleType === 'detail' ? `<button class="action-btn btn-edit" onclick="printReceipt('${c.id}')">🖨️</button>` : ''}
                <button class="action-btn btn-delete" onclick="deleteSaleRecord('${c.id}', '${c.saleType}')">🗑️</button>
            </td>
        </tr>`;
    });
    html += `</tbody></table></div>`;
    listEl.innerHTML = html;

    document.getElementById('salesHistPageInfo').innerText = `Page ${salesHistPage} of ${totalPages}`;
    document.getElementById('btnPrevSalesHist').disabled = salesHistPage === 1;
    document.getElementById('btnNextSalesHist').disabled = salesHistPage === totalPages;
};

window.changeSalesHistPage = function(dir) { salesHistPage += dir; renderSalesHistory(); };

window.deleteSaleRecord = async function(id, saleType) {
    if(!confirm('Delete this sale record? (Stock will NOT be automatically restored)')) return;
    try {
        const col = saleType === 'detail' ? 'sales' : 'quickSales';
        await deleteDoc(doc(db, col, id));
        logActivity(`deleted a ${saleType} sale record`);
    } catch(e) { alert('Error: ' + e.message); }
};

window.clearAllSales = async function() {
    if(!confirm('⚠️ WARNING: Delete ALL sales history permanently?')) return;
    try {
        for(let s of allSales) await deleteDoc(doc(db, 'sales', s.id));
        for(let q of allQuickSales) await deleteDoc(doc(db, 'quickSales', q.id));
        logActivity(`cleared all sales history`);
        alert('✅ All sales cleared!');
    } catch(e) { alert('Error: ' + e.message); }
};

// ==========================================
// 💸 EXPENSES MANAGEMENT
// ==========================================
window.addExpense = async function(event) {
    const branch = requireSpecificBranch('ዕለታዊ ወጪ ለመመዝገብ');
    if (!branch) return;
    const category = document.getElementById('expCat').value;
    const amount = parseFloat(document.getElementById('expAmount').value); 
    const date = document.getElementById('expDate').value; 
    const note = document.getElementById('expNote').value.trim();

    if(!category || isNaN(amount) || amount <= 0 || !date) { alert('Please fill Category, Amount, and Date'); return; }

    const btn = (event && event.target) || document.getElementById('btnSaveExp');
    if (btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.innerText = '⏳ እየተመዘገበ ነው...';
    }

    try {
        await addDoc(collection(db, 'expenses'), { category, branch, amount, date, note, createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId });
        logActivity(`added daily expense: ${category} (${amount.toFixed(2)} ETB)`); 
        alert('✅ Daily Expense Saved!');
        document.getElementById('expAmount').value = ''; document.getElementById('expNote').value = '';
    } catch(e) { alert('Error: ' + e.message); }
    finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = '💾 Save Expense';
        }
    }
};

window.addFixedExpense = async function(event) {
    const branch = requireSpecificBranch('ቋሚ ወጪ ለመመዝገብ');
    if (!branch) return;
    const category = document.getElementById('fixCat').value;
    const amount = parseFloat(document.getElementById('fixAmount').value); 
    const month = document.getElementById('fixMonth').value; 
    const note = document.getElementById('fixNote').value.trim();

    if(!category || isNaN(amount) || amount <= 0 || !month) { alert('Please fill Category, Amount, and Month'); return; }

    const btn = (event && event.target) || document.getElementById('btnSaveFixExp');
    if (btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.innerText = '⏳ እየተመዘገበ ነው...';
    }

    try {
        await addDoc(collection(db, 'fixedExpenses'), { category, branch, amount, month, note, createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId });
        logActivity(`added fixed expense: ${category} (${amount.toFixed(2)} ETB)`); 
        alert('✅ Fixed Expense Saved!');
        document.getElementById('fixAmount').value = ''; document.getElementById('fixNote').value = '';
    } catch(e) { alert('Error: ' + e.message); }
    finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = '💾 Save Expense';
        }
    }
};

window.renderAllExpensesList = function() {
    const listEl = document.getElementById('allExpensesListDisplay'); if(!listEl) return;
    const typeFilter = document.getElementById('listFilterType')?.value || 'all';
    const branchFilter = getSelectedBranch();
    const catFilter = document.getElementById('listFilterCategory')?.value || 'all';
    const dateFilter = document.getElementById('listFilterDate')?.value;
    const monthFilter = document.getElementById('listFilterMonth')?.value;

    let combined = [];
    if(typeFilter === 'all' || typeFilter === 'daily') {
        allExpenses.forEach(e => combined.push({ id: e.id, expType: 'daily', dateOrMonth: e.date, branch: e.branch, category: e.category, amount: e.amount, note: e.note || '-' }));
    }
    if(typeFilter === 'all' || typeFilter === 'fixed') {
        allFixed.forEach(f => combined.push({ id: f.id, expType: 'fixed', dateOrMonth: f.month, branch: f.branch, category: f.category, amount: f.amount, note: f.note || '-' }));
    }

    combined = combined.filter(item => {
        if(branchFilter !== 'all' && item.branch !== branchFilter) return false;
        if(catFilter !== 'all' && item.category !== catFilter) return false;
        if(dateFilter && item.expType === 'daily' && item.dateOrMonth !== dateFilter) return false;
        if(monthFilter && item.dateOrMonth.slice(0,7) !== monthFilter) return false;
        return true;
    });

    combined.sort((a,b) => b.dateOrMonth.localeCompare(a.dateOrMonth));

    if(combined.length === 0) { listEl.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-muted);">No expenses found matching criteria.</p>'; return; }

    let totalSum = 0;
    let html = `<div style="overflow-x:auto;"><table class="data-table"><thead><tr><th>Type</th><th>Date / Month</th><th>Branch</th><th>Category</th><th>Note</th><th>Amount</th><th>Action</th></tr></thead><tbody>`;
    combined.forEach(item => {
        totalSum += item.amount;
        const badge = item.expType === 'daily' ? '<span style="background:rgba(239,68,68,0.1); color:#ef4444; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">Daily</span>' : '<span style="background:rgba(245,158,11,0.1); color:#f59e0b; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">Fixed</span>';
        html += `<tr><td>${badge}</td><td>${item.dateOrMonth}</td><td>${item.branch || 'Main'}</td><td><strong>${item.category}</strong></td><td>${item.note}</td><td><strong style="color:#ef4444;">${item.amount.toFixed(2)}</strong></td><td><button class="action-btn btn-delete" onclick="deleteExpenseRecord('${item.id}', '${item.expType}')">🗑️</button></td></tr>`;
    });
    html += `</tbody></table></div><div style="margin-top:16px; text-align:right; font-size:16px; font-weight:800; color:#ef4444;">Total Filtered Expenses: ${totalSum.toFixed(2)} ETB</div>`;
    listEl.innerHTML = html;
};

window.deleteExpenseRecord = async function(id, expType) {
    if(!confirm('Delete this expense record?')) return;
    try { const col = expType === 'daily' ? 'expenses' : 'fixedExpenses'; await deleteDoc(doc(db, col, id)); logActivity(`deleted a ${expType} expense`); } catch(e) { alert('Error: ' + e.message); }
};

// ==========================================
// 📦 INVENTORY, ALERTS & STOCK ADJUST
// ==========================================
function calculateStockReport() {
    const branchFilter = getSelectedBranch();
    let totalPurchasedQty = 0; let totalPurchasedVal = 0; let totalRemainingQty = 0;
    allMedicines.forEach(m => {
        if (branchFilter !== 'all' && m.branch !== branchFilter) return;
        const qty = m.quantity || 0; const cost = m.cost || 0;
        totalRemainingQty += qty; totalPurchasedVal += (qty * cost);
    });
    let totalSoldQty = 0;
    allSales.forEach(s => {
        if (branchFilter !== 'all' && s.branch !== branchFilter) return;
        totalSoldQty += (s.quantity || 0);
    });
    totalPurchasedQty = totalRemainingQty + totalSoldQty;

    const elPurQty = document.getElementById('totalPurchasedQty'); if(elPurQty) elPurQty.innerText = totalPurchasedQty;
    const elPurVal = document.getElementById('totalPurchasedValue'); if(elPurVal) elPurVal.innerText = totalPurchasedVal.toFixed(2);
    const elSoldQty = document.getElementById('totalSoldQty'); if(elSoldQty) elSoldQty.innerText = totalSoldQty;
    const elRemQty = document.getElementById('totalRemainingQty'); if(elRemQty) elRemQty.innerText = totalRemainingQty;
}

window.loadInventory = function() {
    const listEl = document.getElementById('inventoryList'); const totalValEl = document.getElementById('invTotalValue');
    if(!listEl) return;

    const searchVal = (document.getElementById('searchInventory')?.value || '').toLowerCase();
    const typeFilter = document.getElementById('filterTypeInv')?.value || 'all';
    const catFilter = document.getElementById('filterCategoryInv')?.value || 'all';
    const branchFilter = getSelectedBranch();
    const rowsPerPage = parseInt(document.getElementById('invRowsPerPage')?.value) || 10;

    let filtered = allMedicines.filter(m => {
        const matchSearch = (m.name || '').toLowerCase().includes(searchVal) || (m.batch || '').toLowerCase().includes(searchVal);
        const matchType = typeFilter === 'all' || m.type === typeFilter;
        const matchCat = catFilter === 'all' || m.category === catFilter;
        const matchBranch = branchFilter === 'all' || m.branch === branchFilter;
        return matchSearch && matchType && matchCat && matchBranch;
    });

    let totalValue = 0;
    filtered.forEach(m => { totalValue += ((m.quantity || 0) * (m.price || 0)); });
    if(totalValEl) totalValEl.innerHTML = `${totalValue.toFixed(2)} <small>ETB</small>`;

    if(filtered.length === 0) { listEl.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-muted);">No inventory items found.</p>'; document.getElementById('invPageInfo').innerText = `Page 1 of 1`; } 
    else {
        const totalPages = Math.ceil(filtered.length / rowsPerPage);
        if(invPage > totalPages) invPage = totalPages;
        if(invPage < 1) invPage = 1;
        const start = (invPage - 1) * rowsPerPage;
        const paginated = filtered.slice(start, start + rowsPerPage);

        let html = `<div style="overflow-x:auto;"><table class="data-table"><thead><tr><th>Branch</th><th>Item Name</th><th>Category</th><th>Batch</th><th>Exp Date</th><th>Cost</th><th>Sell Price</th><th>In Stock</th><th>Total Value</th></tr></thead><tbody>`;
        paginated.forEach(m => {
            const lineVal = (m.quantity || 0) * (m.price || 0);
            const isLow = m.quantity <= lowStockThreshold;
            html += `<tr style="${isLow ? 'background:rgba(239,68,68,0.05);' : ''}"><td>${m.branch || 'Main'}</td><td><strong>${m.name}</strong></td><td>${m.category || '-'}</td><td>${m.batch || '-'}</td><td>${m.expiry || '-'}</td><td>${(m.cost||0).toFixed(2)}</td><td>${m.price.toFixed(2)}</td><td style="${isLow ? 'color:#ef4444; font-weight:bold;' : 'font-weight:bold; color:#10b981;'}">${m.quantity}</td><td><strong>${lineVal.toFixed(2)}</strong></td></tr>`;
        });
        html += `</tbody></table></div>`;
        listEl.innerHTML = html;

        document.getElementById('invPageInfo').innerText = `Page ${invPage} of ${totalPages}`;
        document.getElementById('btnPrevInv').disabled = invPage === 1;
        document.getElementById('btnNextInv').disabled = invPage === totalPages;
    }

    renderAlerts();
    populateAdjustMedSelect();
};

window.changeInvPage = function(dir) { invPage += dir; loadInventory(); };

function renderAlerts() {
    const expListEl = document.getElementById('expiryListDisplay'); const lowListEl = document.getElementById('lowStockListDisplay');
    if(!expListEl || !lowListEl) return;

    const searchVal = (document.getElementById('searchExpiry')?.value || '').toLowerCase();
    const branchFilter = getSelectedBranch();
    const today = new Date();
    const thresholdDays = parseInt(document.getElementById('settingExpiryLimit')?.value) || 30;

    let expiring = []; let lowStock = [];

    allMedicines.forEach(m => {
        if(branchFilter !== 'all' && m.branch !== branchFilter) return;
        if(searchVal && !(m.name || '').toLowerCase().includes(searchVal) && !(m.batch || '').toLowerCase().includes(searchVal)) return;

        if(m.quantity <= lowStockThreshold) lowStock.push(m);
        if(m.expiry && m.expiry !== '-') {
            const expDate = new Date(m.expiry);
            const diffDays = Math.ceil((expDate - today) / (1000 * 60 * 60 * 24));
            if(diffDays <= thresholdDays) expiring.push({ ...m, diffDays });
        }
    });

    expiring.sort((a,b) => a.diffDays - b.diffDays);
    lowStock.sort((a,b) => a.quantity - b.quantity);

    const perPage = 5;
    const totExpPages = Math.max(1, Math.ceil(expiring.length / perPage));
    if(expPage > totExpPages) expPage = totExpPages;
    const pagExp = expiring.slice((expPage-1)*perPage, expPage*perPage);
    document.getElementById('expPageInfo').innerText = `Page ${expPage} of ${totExpPages}`;
    document.getElementById('btnPrevExp').disabled = expPage === 1;
    document.getElementById('btnNextExp').disabled = expPage === totExpPages;

    if(pagExp.length === 0) expListEl.innerHTML = '<p style="font-size:13px; color:var(--text-muted);">No expiring items.</p>';
    else {
        expListEl.innerHTML = pagExp.map(m => {
            const isExpired = m.diffDays < 0;
            return `<div style="padding:10px; border:1px solid ${isExpired ? '#fca5a5' : '#fcd34d'}; background:${isExpired ? 'rgba(239,68,68,0.05)' : 'rgba(245,158,11,0.05)'}; border-radius:8px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;"><div><strong>${m.name}</strong> <small style="color:var(--text-muted);">(${m.branch || 'Main'})</small><div style="font-size:12px; color:var(--text-muted);">Batch: ${m.batch} | Exp: ${m.expiry}</div></div><span style="font-size:12px; font-weight:bold; color:${isExpired ? '#ef4444' : '#d97706'};">${isExpired ? 'EXPIRED' : m.diffDays + ' days left'}</span></div>`;
        }).join('');
    }

    const totLowPages = Math.max(1, Math.ceil(lowStock.length / perPage));
    if(lowPage > totLowPages) lowPage = totLowPages;
    const pagLow = lowStock.slice((lowPage-1)*perPage, lowPage*perPage);
    document.getElementById('lowPageInfo').innerText = `Page ${lowPage} of ${totLowPages}`;
    document.getElementById('btnPrevLow').disabled = lowPage === 1;
    document.getElementById('btnNextLow').disabled = lowPage === totLowPages;

    if(pagLow.length === 0) lowListEl.innerHTML = '<p style="font-size:13px; color:var(--text-muted);">No low stock items.</p>';
    else {
        lowListEl.innerHTML = pagLow.map(m => `<div style="padding:10px; border:1px solid #fca5a5; background:rgba(239,68,68,0.05); border-radius:8px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;"><div><strong>${m.name}</strong> <small style="color:var(--text-muted);">(${m.branch || 'Main'})</small><div style="font-size:12px; color:var(--text-muted);">Batch: ${m.batch || '-'}</div></div><span style="font-size:13px; font-weight:bold; color:#ef4444;">${m.quantity} left</span></div>`).join('');
    }
}

window.changeExpPage = function(dir) { expPage += dir; renderAlerts(); };
window.changeLowPage = function(dir) { lowPage += dir; renderAlerts(); };

window.populateAdjustMedSelect = function() {
    const branch = getSelectedBranch();
    const searchVal = (document.getElementById('adjustSearchInput')?.value || '').toLowerCase();
    const sel = document.getElementById('adjustMedId'); if(!sel) return;
    sel.innerHTML = '<option value="">-- Select Item --</option>';
    let filtered = allMedicines;
    if(branch && branch !== 'all') filtered = filtered.filter(m => m.branch === branch);
    if(searchVal) filtered = filtered.filter(m => (m.name||'').toLowerCase().includes(searchVal) || (m.batch||'').toLowerCase().includes(searchVal));
    filtered.forEach(m => { sel.innerHTML += `<option value="${m.id}">${m.name} (${m.branch || 'Main'}) - Qty: ${m.quantity} | Price: ${m.price}</option>`; });
};

window.adjustStock = async function() {
    const medId = document.getElementById('adjustMedId').value;
    const newQtyStr = document.getElementById('adjustQty').value;
    const newPriceStr = document.getElementById('adjustPrice').value;
    const reason = document.getElementById('adjustReason').value.trim();

    if(!medId) { alert('Please select an item'); return; }
    if(newQtyStr === '' && newPriceStr === '') { alert('Enter either New Qty or New Sell Price'); return; }

    const med = allMedicines.find(m => m.id === medId); if(!med) return;
    let updates = {};
    if(newQtyStr !== '') updates.quantity = parseInt(newQtyStr);
    if(newPriceStr !== '') updates.price = parseFloat(newPriceStr);

    try {
        await updateDoc(doc(db, 'medicines', medId), updates);
        logActivity(`adjusted stock for ${med.name} (Reason: ${reason || 'Manual Adjustment'})`);
        alert('✅ Stock Adjusted Successfully!');
        document.getElementById('adjustQty').value = ''; document.getElementById('adjustPrice').value = ''; document.getElementById('adjustReason').value = '';
    } catch(e) { alert('Error: ' + e.message); }
};

// ==========================================
// 📥 PURCHASE HISTORY & 🛒 AUTO RE-ORDER
// ==========================================
window.renderPurchaseHistory = async function() {
    const listEl = document.getElementById('purchaseHistoryList');
    if (!listEl) return;
    const searchVal = (document.getElementById('searchPurchaseHist')?.value || '').toLowerCase();
    const rowsPerPage = parseInt(document.getElementById('purchaseHistRowsPerPage')?.value) || 10;

    listEl.innerHTML = '<p style="text-align:center; padding:20px;">⏳ በመጫን ላይ...</p>';

    try {
        const q = query(collection(db, 'purchaseHistory'), where('pharmacyId', '==', currentUserPharmacyId));
        const snap = await getDocs(q);
        const branchFilter = getSelectedBranch();
        let history = [];
        snap.forEach(doc => {
            const d = doc.data();
            if (branchFilter === 'all' || d.branch === branchFilter) {
                history.push({ id: doc.id, ...d });
            }
        });

        history.sort((a, b) => {
            const timeA = a.createdAt ? a.createdAt.seconds : 0;
            const timeB = b.createdAt ? b.createdAt.seconds : 0;
            return timeB - timeA;
        });

        if (searchVal) {
            history = history.filter(h => 
                (h.name || '').toLowerCase().includes(searchVal) || 
                (h.batch || '').toLowerCase().includes(searchVal) || 
                (h.supplier || '').toLowerCase().includes(searchVal)
            );
        }

        if (history.length === 0) {
            listEl.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-muted);">ምንም የግዢ ታሪክ አልተገኘም።</p>';
            document.getElementById('purchaseHistPageInfo').innerText = `Page 1 of 1`;
            return;
        }

        const totalPages = Math.ceil(history.length / rowsPerPage) || 1;
        if (purchaseHistPage > totalPages) purchaseHistPage = totalPages;
        if (purchaseHistPage < 1) purchaseHistPage = 1;

        const startIndex = (purchaseHistPage - 1) * rowsPerPage;
        const paginatedHistory = history.slice(startIndex, startIndex + rowsPerPage);

        let html = `<table class="data-table"><thead><tr><th>Date</th><th>Type</th><th>Item Name</th><th>Batch</th><th>Supplier</th><th>Branch</th><th>Added Qty</th><th>Cost</th></tr></thead><tbody>`;
        paginatedHistory.forEach(h => {
            const badge = h.type === 'Restock' 
                ? '<span style="background:rgba(16,185,129,0.1); color:#10b981; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">➕ Restock</span>' 
                : '<span style="background:rgba(59,130,246,0.1); color:#3b82f6; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">🆕 New</span>';
            html += `<tr>
                <td>${h.date || '-'}</td>
                <td>${badge}</td>
                <td><strong>${h.name}</strong></td>
                <td>${h.batch || '-'}</td>
                <td>${h.supplier || '-'}</td>
                <td>${h.branch || 'Main'}</td>
                <td style="color:#10b981; font-weight:bold;">+${h.addedQty}</td>
                <td>${h.cost ? h.cost.toFixed(2) : '-'} ETB</td>
            </tr>`;
        });
        html += `</tbody></table>`;
        listEl.innerHTML = html;

        document.getElementById('purchaseHistPageInfo').innerText = `Page ${purchaseHistPage} of ${totalPages}`;
        document.getElementById('btnPrevPurchaseHist').disabled = purchaseHistPage === 1;
        document.getElementById('btnNextPurchaseHist').disabled = purchaseHistPage === totalPages;

    } catch (e) { listEl.innerHTML = `<p style="color:red;">Error: ${e.message}</p>`; }
};

window.changePurchaseHistPage = function(dir) { purchaseHistPage += dir; renderPurchaseHistory(); };

window.renderAutoReorder = function() {
    const tbody = document.getElementById('reorderTableBody');
    const supFilter = document.getElementById('reorderSupplierFilter');
    if (!tbody || !supFilter) return;

    const currentSup = supFilter.value;
    const rowsPerPage = parseInt(document.getElementById('reorderRowsPerPage')?.value) || 10;

    const branchFilter = getSelectedBranch();
    let lowItems = allMedicines.filter(m => m.quantity <= lowStockThreshold && (branchFilter === 'all' || m.branch === branchFilter));

    const suppliers = [...new Set(lowItems.map(m => m.supplier).filter(s => s && s !== '-'))];
    supFilter.innerHTML = '<option value="all">🏭 All Suppliers</option>';
    suppliers.forEach(s => {
        supFilter.innerHTML += `<option value="${s}" ${currentSup === s ? 'selected' : ''}>${s}</option>`;
    });

    if (currentSup !== 'all') {
        lowItems = lowItems.filter(m => m.supplier === currentSup);
    }

    if (lowItems.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">🎉 ምንም ክምችቱ ያነሰ መድኃኒት የለም!</td></tr>';
        document.getElementById('reorderPageInfo').innerText = `Page 1 of 1`;
        return;
    }

    const totalPages = Math.ceil(lowItems.length / rowsPerPage) || 1;
    if (reorderPage > totalPages) reorderPage = totalPages;
    if (reorderPage < 1) reorderPage = 1;

    const startIndex = (reorderPage - 1) * rowsPerPage;
    const paginatedItems = lowItems.slice(startIndex, startIndex + rowsPerPage);

    let html = '';
    paginatedItems.forEach(m => {
        const suggestedQty = Math.max(10, (lowStockThreshold * 2) - m.quantity);
        html += `<tr>
            <td><strong>${m.name}</strong></td>
            <td>${m.batch || '-'}</td>
            <td>${m.supplier || '-'}</td>
            <td style="color:#ef4444; font-weight:bold;">${m.quantity}</td>
            <td><input type="number" class="reorder-qty-input" value="${suggestedQty}" min="1" style="width:80px; padding:6px; text-align:center;"></td>
        </tr>`;
    });
    tbody.innerHTML = html;

    document.getElementById('reorderPageInfo').innerText = `Page ${reorderPage} of ${totalPages}`;
    document.getElementById('btnPrevReorder').disabled = reorderPage === 1;
    document.getElementById('btnNextReorder').disabled = reorderPage === totalPages;
};

window.changeReorderPage = function(dir) { reorderPage += dir; renderAutoReorder(); };

window.downloadPurchaseOrderPDF = function() {
    const sup = document.getElementById('reorderSupplierFilter').value;
    const phName = document.getElementById('hdrPharmacyName').innerText;
    const date = new Date().toISOString().split('T')[0];

    const branchFilter = getSelectedBranch();
    let lowItems = allMedicines.filter(m => m.quantity <= lowStockThreshold && (branchFilter === 'all' || m.branch === branchFilter));
    if (sup !== 'all') lowItems = lowItems.filter(m => m.supplier === sup);

    if (lowItems.length === 0) { alert('⚠️ ለማውረድ ምንም የተመረጠ መድኃኒት የለም።'); return; }

    let rowsHtml = '';
    lowItems.forEach((m, index) => {
        const suggestedQty = Math.max(10, (lowStockThreshold * 2) - m.quantity);
        rowsHtml += `
            <tr style="border-bottom: 1px solid #e5e7eb;">
                <td style="padding: 10px; border: 1px solid #d1d5db;">${index + 1}</td>
                <td style="padding: 10px; border: 1px solid #d1d5db;"><strong>${m.name}</strong></td>
                <td style="padding: 10px; border: 1px solid #d1d5db;">${m.batch || '-'}</td>
                <td style="padding: 10px; border: 1px solid #d1d5db;">${m.supplier || '-'}</td>
                <td style="padding: 10px; border: 1px solid #d1d5db; text-align: center;">${m.quantity}</td>
                <td style="padding: 10px; border: 1px solid #d1d5db; text-align: center; font-weight: bold;">${suggestedQty}</td>
            </tr>
        `;
    });

    const fullHtml = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>Purchase Order</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 30px; color: #111827; margin: 0; }
                table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
                th { background-color: #f3f4f6; padding: 10px; text-align: left; border: 1px solid #d1d5db; }
                td { padding: 10px; border: 1px solid #d1d5db; }
                .no-print-btn { display: inline-block; background: #10b981; color: white; padding: 10px 20px; border: none; border-radius: 6px; font-size: 14px; font-weight: bold; cursor: pointer; margin-bottom: 20px; }
                @media print { .no-print-btn { display: none !important; } }
            </style>
        </head>
        <body>
            <button class="no-print-btn" onclick="window.print()">🖨️ Print / Save as PDF</button>
            <div style="text-align: center; border-bottom: 2px solid #eab308; padding-bottom: 15px; margin-bottom: 20px;">
                <h1 style="margin: 0; color: #1e293b; font-size: 24px;">${phName}</h1>
                <h3 style="margin: 5px 0 0; color: #4b5563; font-size: 16px;">PURCHASE ORDER (የግዢ ትዕዛዝ)</h3>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 20px; font-size: 13px;">
                <div><strong>Supplier:</strong> ${sup === 'all' ? 'All Suppliers' : sup}</div>
                <div><strong>Date:</strong> ${date}</div>
            </div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 40px;">#</th>
                        <th>Item Name</th>
                        <th>Batch</th>
                        <th>Supplier</th>
                        <th style="text-align: center;">Current Stock</th>
                        <th style="text-align: center;">Order Qty</th>
                    </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
            </table>
            <div style="margin-top: 50px; display: flex; justify-content: space-between; font-size: 13px;">
                <div>Prepared By: _______________________</div>
                <div>Approved By: _______________________</div>
            </div>
        </body>
        </html>
    `;

    const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const iframe = document.getElementById('pdfIframe');
    const downloadLink = document.getElementById('pdfDownloadLink');
    
    if (iframe && downloadLink) {
        iframe.src = url;
        downloadLink.href = url;
        downloadLink.download = `Purchase_Order_${sup === 'all' ? 'All' : sup}_${date}.html`;
        document.getElementById('pdfDownloadModal').classList.add('open');
    }
};

// ==========================================
// 📊 DASHBOARD & CHARTS (Matched to Image 2)
// ==========================================
window.loadDashboard = function() {
    const monthPicker = document.getElementById('dashMonthPicker'); 
    const branchFilter = getSelectedBranch();
    if(!monthPicker) return;
    const selectedMonth = monthPicker.value || new Date().toISOString().slice(0, 7);

    // Dynamic Greeting Time
    const hour = new Date().getHours();
    const greetEl = document.getElementById('dashGreetingTitle');
    if (greetEl) {
        if (hour < 12) greetEl.innerText = 'Good Morning!';
        else if (hour < 18) greetEl.innerText = 'Good Afternoon!';
        else greetEl.innerText = 'Good Evening!';
    }

    let grossIncome = 0; let totalCOGS = 0; let txCount = 0;
    let dailyIncomeMap = {};

    allSales.forEach(s => {
        if(branchFilter !== 'all' && s.branch !== branchFilter) return;
        if(s.date && s.date.startsWith(selectedMonth)) {
            grossIncome += (s.total || 0);
            totalCOGS += ((s.cost || 0) * (s.quantity || 0));
            txCount++;
            const day = s.date.slice(8, 10);
            dailyIncomeMap[day] = (dailyIncomeMap[day] || 0) + (s.total || 0);
        }
    });

    allQuickSales.forEach(q => {
        if(branchFilter !== 'all' && q.branch !== branchFilter) return;
        if(q.date && q.date.startsWith(selectedMonth)) {
            grossIncome += (q.amount || 0);
            txCount++;
            const day = q.date.slice(8, 10);
            dailyIncomeMap[day] = (dailyIncomeMap[day] || 0) + (q.amount || 0);
        }
    });

    let totalExpenses = 0; let expCategoryMap = {};
    allExpenses.forEach(e => {
        if(branchFilter !== 'all' && e.branch !== branchFilter) return;
        if(e.date && e.date.startsWith(selectedMonth)) {
            totalExpenses += (e.amount || 0);
            expCategoryMap[e.category] = (expCategoryMap[e.category] || 0) + (e.amount || 0);
        }
    });
    allFixed.forEach(f => {
        if(branchFilter !== 'all' && f.branch !== branchFilter) return;
        if(f.month === selectedMonth) {
            totalExpenses += (f.amount || 0);
            expCategoryMap[f.category] = (expCategoryMap[f.category] || 0) + (f.amount || 0);
        }
    });

    const netProfit = grossIncome - totalCOGS - totalExpenses;

    // Count low stock & expired/expiring items
    let lowStockCount = 0;
    let expiredCount = 0;
    let expiringSoonCount = 0;
    const todayDash = new Date();
    const expiryLimitDays = parseInt(document.getElementById('settingExpiryLimit')?.value) || (typeof expiryAlertThreshold !== 'undefined' ? expiryAlertThreshold : 30);

    allMedicines.forEach(m => {
        if (branchFilter !== 'all' && m.branch !== branchFilter) return;
        if ((m.quantity || 0) <= lowStockThreshold) lowStockCount++;
        if (m.expiry && m.expiry !== '-') {
            const expDate = new Date(m.expiry);
            if (!isNaN(expDate.getTime())) {
                const diffDays = Math.ceil((expDate - todayDash) / (1000 * 60 * 60 * 24));
                if (diffDays < 0) expiredCount++;
                else if (diffDays <= expiryLimitDays) expiringSoonCount++;
            }
        }
    });

    document.getElementById('dashGrossIncome').innerText = `ETB ${grossIncome.toFixed(2)}`;
    document.getElementById('dashTotalExpense').innerText = `ETB ${totalExpenses.toFixed(2)}`;
    document.getElementById('dashNetProfit').innerText = `ETB ${netProfit.toFixed(2)}`;
    const lowStockEl = document.getElementById('dashLowStockCount');
    if (lowStockEl) lowStockEl.innerText = `${lowStockCount} Items`;
    const expiredEl = document.getElementById('dashExpiredCount');
    if (expiredEl) {
        const totalExpAlert = expiredCount + expiringSoonCount;
        expiredEl.innerText = expiredCount > 0 && expiringSoonCount > 0
            ? `${expiredCount} Exp / ${expiringSoonCount} Soon`
            : `${totalExpAlert} Items`;
    }
    const txEl = document.getElementById('dashTotalSalesCount');
    if (txEl) txEl.innerText = `${txCount} Tx`;

    // Render Recent Transactions Preview (Image 2 bottom)
    renderDashRecentTransactions(branchFilter);

    // Render Yellow Area Chart (Image 2 Sales Overview)
    const ctxDaily = document.getElementById('dailyChartCanvas');
    if(ctxDaily) {
        if(dailyChartInstance) dailyChartInstance.destroy();
        const days = Array.from({length: 31}, (_, i) => String(i + 1).padStart(2, '0'));
        const dataVals = days.map(d => dailyIncomeMap[d] || 0);

        const ctx2d = ctxDaily.getContext('2d');
        const gradient = ctx2d.createLinearGradient(0, 0, 0, 240);
        gradient.addColorStop(0, 'rgba(250, 204, 21, 0.45)');
        gradient.addColorStop(1, 'rgba(250, 204, 21, 0.02)');

        dailyChartInstance = new Chart(ctxDaily, {
            type: 'line',
            data: {
                labels: days,
                datasets: [{
                    label: 'Sales (ETB)',
                    data: dataVals,
                    borderColor: '#eab308',
                    backgroundColor: gradient,
                    borderWidth: 2.5,
                    fill: true,
                    tension: 0.35,
                    pointRadius: 2.5,
                    pointBackgroundColor: '#eab308'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    y: { beginAtZero: true, grid: { color: 'rgba(148, 163, 184, 0.15)' } },
                    x: { grid: { display: false } }
                }
            }
        });
    }

    // Expense Pie Chart
    const ctxPie = document.getElementById('expensePieChartCanvas');
    const legendEl = document.getElementById('expenseLegend');
    if(ctxPie && legendEl) {
        if(expensePieChartInstance) expensePieChartInstance.destroy();
        const labels = Object.keys(expCategoryMap);
        const vals = Object.values(expCategoryMap);
        const colors = ['#facc15', '#3b82f6', '#ef4444', '#10b981', '#8b5cf6', '#ec4899', '#14b8a6'];

        if(labels.length === 0) {
            legendEl.innerHTML = '<p style="font-size:13px; color:var(--text-muted);">No expenses recorded this month.</p>';
        } else {
            expensePieChartInstance = new Chart(ctxPie, {
                type: 'doughnut',
                data: { labels: labels, datasets: [{ data: vals, backgroundColor: colors.slice(0, labels.length), borderWidth: 0 }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, cutout: '70%' }
            });
            legendEl.innerHTML = labels.map((lbl, idx) => `<div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--border); font-size:13px;"><span style="display:flex; align-items:center; gap:8px;"><span style="width:12px; height:12px; border-radius:50%; background:${colors[idx % colors.length]}; display:inline-block;"></span>${lbl}</span><strong>${vals[idx].toFixed(2)} ETB</strong></div>`).join('');
        }
    }

    renderTopPerformers(selectedMonth, branchFilter);
};

function renderDashRecentTransactions(branchFilter) {
    const container = document.getElementById('dashRecentTxList');
    if (!container) return;

    let combined = [];
    allSales.forEach(s => {
        if (branchFilter !== 'all' && s.branch !== branchFilter) return;
        combined.push({ date: s.date, name: s.medicineName, qty: s.quantity, amount: s.total, method: s.paymentMethod });
    });
    allQuickSales.forEach(q => {
        if (branchFilter !== 'all' && q.branch !== branchFilter) return;
        combined.push({ date: q.date, name: `Quick Sale (${q.type})`, qty: 1, amount: q.amount, method: 'cash' });
    });

    combined.sort((a, b) => new Date(b.date) - new Date(a.date));
    const recent = combined.slice(0, 5);

    if (recent.length === 0) {
        container.innerHTML = '<p style="text-align:center; padding:16px; color:var(--text-muted); font-size:13px;">No recent transactions yet.</p>';
        return;
    }

    container.innerHTML = recent.map(tx => `
        <div class="recent-tx-row">
            <div style="display:flex; align-items:center; gap:10px;">
                <div style="width:36px; height:36px; border-radius:10px; background:#fef9c3; display:flex; align-items:center; justify-content:center; font-size:16px;">💊</div>
                <div>
                    <div style="font-weight:700; font-size:13.5px; color:var(--text-main);">${tx.name}</div>
                    <div style="font-size:11.5px; color:var(--text-muted);">${tx.date} • Qty: ${tx.qty} • <span style="text-transform:capitalize;">${tx.method}</span></div>
                </div>
            </div>
            <div style="font-weight:800; color:#10b981; font-size:14px;">+ETB ${tx.amount.toFixed(2)}</div>
        </div>
    `).join('');
}

function renderTopPerformers(selectedMonth, branchFilter) {
    const qtyBody = document.getElementById('topSellingTableBody');
    const revBody = document.getElementById('topRevenueTableBody');
    if (!qtyBody || !revBody) return;

    let medStats = {};
    allSales.forEach(s => {
        if (branchFilter !== 'all' && s.branch !== branchFilter) return;
        if (s.date && s.date.startsWith(selectedMonth)) {
            const name = s.medicineName || 'Unknown';
            if (!medStats[name]) medStats[name] = { qty: 0, rev: 0 };
            medStats[name].qty += (s.quantity || 0);
            medStats[name].rev += (s.total || 0);
        }
    });

    const statsArray = Object.keys(medStats).map(name => ({ name, qty: medStats[name].qty, rev: medStats[name].rev }));
    const topQty = [...statsArray].sort((a, b) => b.qty - a.qty).slice(0, 10);
    const topRev = [...statsArray].sort((a, b) => b.rev - a.rev).slice(0, 10);

    if (topQty.length === 0) qtyBody.innerHTML = '<tr><td colspan="2" style="text-align:center; color:var(--text-muted);">No sales data</td></tr>';
    else qtyBody.innerHTML = topQty.map((m, i) => `<tr><td><strong>${i+1}.</strong> ${m.name}</td><td style="color:#10b981; font-weight:bold;">${m.qty}</td></tr>`).join('');

    if (topRev.length === 0) revBody.innerHTML = '<tr><td colspan="2" style="text-align:center; color:var(--text-muted);">No sales data</td></tr>';
    else revBody.innerHTML = topRev.map((m, i) => `<tr><td><strong>${i+1}.</strong> ${m.name}</td><td style="color:#d97706; font-weight:bold;">${m.rev.toFixed(2)}</td></tr>`).join('');
}

// ==========================================
// 📄 REPORTS
// ==========================================
window.toggleReportDatePickers = function() {
    const type = document.getElementById('reportTypeSelect').value;
    document.getElementById('repDateDiv').style.display = (type === 'daily' || type === 'weekly') ? 'block' : 'none';
    document.getElementById('repMonthDiv').style.display = (type === 'monthly' || type === 'quarterly' || type === 'semiannual' || type === 'yearly') ? 'block' : 'none';
    generateReport();
};

window.generateReport = function() {
    const type = document.getElementById('reportTypeSelect').value;
    const branchFilter = getSelectedBranch();
    const refDateStr = document.getElementById('repDateInput').value;
    const refMonthStr = document.getElementById('repMonthInput').value;
    const displayArea = document.getElementById('reportDisplayArea');

    let periodTitle = '';
    let filterFn = (dateStr) => false;

    if (type === 'daily') {
        periodTitle = `Daily Report - ${refDateStr}`;
        filterFn = (d) => d === refDateStr;
    } else if (type === 'weekly') {
        const end = new Date(refDateStr);
        const start = new Date(end); start.setDate(end.getDate() - 6);
        const startStr = start.toISOString().split('T')[0];
        periodTitle = `Weekly Report (${startStr} to ${refDateStr})`;
        filterFn = (d) => d >= startStr && d <= refDateStr;
    } else if (type === 'monthly') {
        periodTitle = `Monthly Report - ${refMonthStr}`;
        filterFn = (d) => d && d.startsWith(refMonthStr);
    } else if (type === 'quarterly') {
        periodTitle = `Quarterly Report ending ${refMonthStr}`;
        const [y, m] = refMonthStr.split('-').map(Number);
        const startM = new Date(y, m - 3, 1).toISOString().slice(0, 7);
        filterFn = (d) => d && d.slice(0, 7) >= startM && d.slice(0, 7) <= refMonthStr;
    } else if (type === 'semiannual') {
        periodTitle = `Semi-Annual Report ending ${refMonthStr}`;
        const [y, m] = refMonthStr.split('-').map(Number);
        const startM = new Date(y, m - 6, 1).toISOString().slice(0, 7);
        filterFn = (d) => d && d.slice(0, 7) >= startM && d.slice(0, 7) <= refMonthStr;
    } else if (type === 'yearly') {
        const year = refMonthStr.slice(0, 4);
        periodTitle = `Annual Report - ${year}`;
        filterFn = (d) => d && d.startsWith(year);
    }

    let rev = 0, cogs = 0, exp = 0, txCount = 0;
    let cashTotal = 0, transferTotal = 0, creditTotal = 0;
    let salesRows = '';

    allSales.forEach(s => {
        if (branchFilter !== 'all' && s.branch !== branchFilter) return;
        if (filterFn(s.date)) {
            rev += s.total; cogs += ((s.cost || 0) * (s.quantity || 0)); txCount++;
            if (s.paymentMethod === 'cash') cashTotal += s.total;
            else if (s.paymentMethod === 'transfer') transferTotal += s.total;
            else if (s.paymentMethod === 'credit') creditTotal += s.total;
            salesRows += `<tr><td>${s.date}</td><td>${s.medicineName}</td><td>${s.quantity}</td><td>${s.total.toFixed(2)}</td><td>${s.paymentMethod}</td></tr>`;
        }
    });

    allQuickSales.forEach(q => {
        if (branchFilter !== 'all' && q.branch !== branchFilter) return;
        if (filterFn(q.date)) {
            rev += q.amount; cashTotal += q.amount; txCount++;
            salesRows += `<tr><td>${q.date}</td><td>Quick Sale (${q.type})</td><td>1</td><td>${q.amount.toFixed(2)}</td><td>cash</td></tr>`;
        }
    });

    allExpenses.forEach(e => {
        if (branchFilter !== 'all' && e.branch !== branchFilter) return;
        if (filterFn(e.date)) exp += e.amount;
    });

    allFixed.forEach(f => {
        if (branchFilter !== 'all' && f.branch !== branchFilter) return;
        if (filterFn(f.month + '-01')) exp += f.amount;
    });

    const profit = rev - cogs - exp;
    const phName = document.getElementById('hdrPharmacyName').innerText;

    displayArea.innerHTML = `
        <div class="modern-report" id="printableReportArea">
            <div class="rep-header">
                <div><h2>${phName}</h2><p>${periodTitle} | Branch: ${branchFilter === 'all' ? 'All Branches' : branchFilter}</p></div>
                <div style="text-align:right; font-size:12px; color:#64748b;">Generated on:<br><strong>${new Date().toLocaleDateString()}</strong></div>
            </div>
            <div class="rep-grid">
                <div class="rep-card"><div class="lbl">Total Revenue</div><div class="val">${rev.toFixed(2)}</div></div>
                <div class="rep-card expense"><div class="lbl">Total Expenses</div><div class="val">${exp.toFixed(2)}</div></div>
                <div class="rep-card profit"><div class="lbl">Net Profit</div><div class="val">${profit.toFixed(2)}</div></div>
                <div class="rep-card count"><div class="lbl">Transactions</div><div class="val">${txCount}</div></div>
            </div>
            <div class="rep-section">
                <h3>Payment Breakdown</h3>
                <div class="rep-payment-grid">
                    <div class="rep-payment-box"><div style="font-size:12px; color:#64748b;">💵 Cash</div><div style="font-size:18px; font-weight:800;">${cashTotal.toFixed(2)}</div></div>
                    <div class="rep-payment-box"><div style="font-size:12px; color:#64748b;">🏦 Transfer</div><div style="font-size:18px; font-weight:800;">${transferTotal.toFixed(2)}</div></div>
                    <div class="rep-payment-box"><div style="font-size:12px; color:#64748b;">📝 Credit</div><div style="font-size:18px; font-weight:800;">${creditTotal.toFixed(2)}</div></div>
                </div>
            </div>
            <div class="rep-section">
                <h3>Transaction Details</h3>
                <table class="rep-table">
                    <thead><tr><th>Date</th><th>Item</th><th>Qty</th><th>Total</th><th>Payment</th></tr></thead>
                    <tbody>${salesRows || '<tr><td colspan="5" style="text-align:center;">No transactions in this period.</td></tr>'}</tbody>
                </table>
            </div>
        </div>
    `;
    displayArea.style.display = 'block';
};

window.previewAndPrintReport = function() {
    generateReport();
    const content = document.getElementById('printableReportArea').innerHTML;
    const win = window.open('', '_blank');
    win.document.write(`<html><head><title>Print Report</title><style>body{font-family:sans-serif; padding:20px;} .rep-grid{display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin-bottom:20px;} .rep-card{border:1px solid #ccc; padding:10px; border-radius:6px;} .rep-payment-grid{display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin-bottom:20px;} .rep-payment-box{border:1px solid #ccc; padding:10px; text-align:center;} table{width:100%; border-collapse:collapse;} th,td{border:1px solid #ccc; padding:8px; text-align:left; font-size:12px;}</style></head><body>${content}<script>window.onload=function(){window.print();}<\/script></body></html>`);
    win.document.close();
};

window.exportReportToCSV = function() {
    generateReport();
    const rows = document.querySelectorAll('#printableReportArea table tr');
    let csv = [];
    rows.forEach(row => {
        const cols = row.querySelectorAll('td, th');
        let rowData = [];
        cols.forEach(col => rowData.push('"' + col.innerText.replace(/"/g, '""') + '"'));
        csv.push(rowData.join(','));
    });
    const blob = new Blob([csv.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `Pharmacy_Report_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
};

window.loadDailyReport = function() {
    const dateVal = document.getElementById('dailyReportDate')?.value;
    const branchVal = getSelectedBranch();
    const searchVal = (document.getElementById('searchDailySales')?.value || '').toLowerCase();
    const rowsPerPage = parseInt(document.getElementById('dailyRowsPerPage')?.value) || 10;
    if(!dateVal) return;

    let rev = 0, cogs = 0, exp = 0, cash = 0, transfer = 0, credit = 0;
    let filteredSales = [];

    allSales.forEach(s => {
        if(branchVal !== 'all' && s.branch !== branchVal) return;
        if(s.date === dateVal) {
            const sTotal = Number(s.total) || 0;
            const sCost = Number(s.cost) || 0;
            const sQty = Number(s.quantity) || 0;
            rev += sTotal;
            cogs += (sCost * sQty);
            if(s.paymentMethod === 'cash') cash += sTotal;
            else if(s.paymentMethod === 'transfer') transfer += sTotal;
            else if(s.paymentMethod === 'credit') credit += sTotal;
            if(!searchVal || (s.medicineName||'').toLowerCase().includes(searchVal)) {
                filteredSales.push({ ...s, total: sTotal, quantity: sQty });
            }
        }
    });

    allQuickSales.forEach(q => {
        if(branchVal !== 'all' && q.branch !== branchVal) return;
        if(q.date === dateVal) {
            const qAmt = Number(q.amount) || 0;
            rev += qAmt;
            cash += qAmt;
            if(!searchVal || ('quick sale').includes(searchVal)) {
                filteredSales.push({ medicineName: `Quick Sale (${q.type})`, quantity: 1, total: qAmt, paymentMethod: 'cash' });
            }
        }
    });

    allExpenses.forEach(e => {
        if(branchVal !== 'all' && e.branch !== branchVal) return;
        if(e.date === dateVal) exp += (Number(e.amount) || 0);
    });

    document.getElementById('dailyTotalRevenue').innerText = rev.toFixed(2);
    document.getElementById('dailyTotalExpense').innerText = exp.toFixed(2);
    document.getElementById('dailyNetProfit').innerText = (rev - cogs - exp).toFixed(2);
    document.getElementById('dailyCash').innerText = cash.toFixed(2);
    document.getElementById('dailyTransfer').innerText = transfer.toFixed(2);
    document.getElementById('dailyCredit').innerText = credit.toFixed(2);

    const listEl = document.getElementById('dailySalesList'); if(!listEl) return;
    if(filteredSales.length === 0) {
        listEl.innerHTML = '<p style="text-align:center; padding:15px; color:var(--text-muted);">No sales on this date.</p>';
        document.getElementById('dailyPageInfo').innerText = 'Page 1 of 1';
        return;
    }

    const totPages = Math.ceil(filteredSales.length / rowsPerPage);
    if(dailyPage > totPages) dailyPage = totPages;
    const pag = filteredSales.slice((dailyPage-1)*rowsPerPage, dailyPage*rowsPerPage);

    listEl.innerHTML = `<table class="data-table"><thead><tr><th>Item</th><th>Qty</th><th>Total</th><th>Payment</th></tr></thead><tbody>` +
        pag.map(s => `<tr><td>${s.medicineName}</td><td>${s.quantity}</td><td><strong>${(Number(s.total) || 0).toFixed(2)}</strong></td><td style="text-transform:capitalize;">${s.paymentMethod}</td></tr>`).join('') +
        `</tbody></table>`;
    document.getElementById('dailyPageInfo').innerText = `Page ${dailyPage} of ${totPages}`;
    document.getElementById('btnPrevDaily').disabled = dailyPage === 1;
    document.getElementById('btnNextDaily').disabled = dailyPage === totPages;
};

window.changeDailyPage = function(dir) { dailyPage += dir; loadDailyReport(); };

window.loadMonthlyReport = function() {
    const monthVal = document.getElementById('monthlyReportMonth')?.value;
    const branchVal = getSelectedBranch();
    const searchVal = (document.getElementById('searchMonthlySales')?.value || '').toLowerCase();
    const rowsPerPage = parseInt(document.getElementById('monthlyRowsPerPage')?.value) || 10;
    if(!monthVal) return;

    let rev = 0, cogs = 0, exp = 0, cash = 0, transfer = 0, credit = 0;
    let filteredSales = [];

    allSales.forEach(s => {
        if(branchVal !== 'all' && s.branch !== branchVal) return;
        if(s.date && s.date.startsWith(monthVal)) {
            const sTotal = Number(s.total) || 0;
            const sCost = Number(s.cost) || 0;
            const sQty = Number(s.quantity) || 0;
            rev += sTotal;
            cogs += (sCost * sQty);
            if(s.paymentMethod === 'cash') cash += sTotal;
            else if(s.paymentMethod === 'transfer') transfer += sTotal;
            else if(s.paymentMethod === 'credit') credit += sTotal;
            if(!searchVal || (s.medicineName||'').toLowerCase().includes(searchVal)) {
                filteredSales.push({ ...s, total: sTotal, quantity: sQty });
            }
        }
    });

    allQuickSales.forEach(q => {
        if(branchVal !== 'all' && q.branch !== branchVal) return;
        if(q.date && q.date.startsWith(monthVal)) {
            const qAmt = Number(q.amount) || 0;
            rev += qAmt;
            cash += qAmt;
            if(!searchVal || ('quick sale').includes(searchVal)) {
                filteredSales.push({ date: q.date, medicineName: `Quick Sale (${q.type})`, quantity: 1, total: qAmt, paymentMethod: 'cash' });
            }
        }
    });

    allExpenses.forEach(e => {
        if(branchVal !== 'all' && e.branch !== branchVal) return;
        if(e.date && e.date.startsWith(monthVal)) exp += (Number(e.amount) || 0);
    });
    allFixed.forEach(f => {
        if(branchVal !== 'all' && f.branch !== branchVal) return;
        if(f.month === monthVal) exp += (Number(f.amount) || 0);
    });

    document.getElementById('monthlyTotalRevenue').innerText = rev.toFixed(2);
    document.getElementById('monthlyTotalExpense').innerText = exp.toFixed(2);
    document.getElementById('monthlyNetProfit').innerText = (rev - cogs - exp).toFixed(2);
    document.getElementById('monthlyCash').innerText = cash.toFixed(2);
    document.getElementById('monthlyTransfer').innerText = transfer.toFixed(2);
    document.getElementById('monthlyCredit').innerText = credit.toFixed(2);

    const listEl = document.getElementById('monthlySalesList'); if(!listEl) return;
    if(filteredSales.length === 0) {
        listEl.innerHTML = '<p style="text-align:center; padding:15px; color:var(--text-muted);">No sales in this month.</p>';
        document.getElementById('monthlyPageInfo').innerText = 'Page 1 of 1';
        return;
    }

    const totPages = Math.ceil(filteredSales.length / rowsPerPage);
    if(monthlyPage > totPages) monthlyPage = totPages;
    const pag = filteredSales.slice((monthlyPage-1)*rowsPerPage, monthlyPage*rowsPerPage);

    listEl.innerHTML = `<table class="data-table"><thead><tr><th>Date</th><th>Item</th><th>Qty</th><th>Total</th><th>Payment</th></tr></thead><tbody>` +
        pag.map(s => `<tr><td>${s.date}</td><td>${s.medicineName}</td><td>${s.quantity}</td><td><strong>${(Number(s.total) || 0).toFixed(2)}</strong></td><td style="text-transform:capitalize;">${s.paymentMethod}</td></tr>`).join('') +
        `</tbody></table>`;
    document.getElementById('monthlyPageInfo').innerText = `Page ${monthlyPage} of ${totPages}`;
    document.getElementById('btnPrevMonthly').disabled = monthlyPage === 1;
    document.getElementById('btnNextMonthly').disabled = monthlyPage === totPages;
};

window.changeMonthlyPage = function(dir) { monthlyPage += dir; loadMonthlyReport(); };

// ==========================================
// 💳 CREDIT MANAGEMENT
// ==========================================
window.renderUnpaidCredits = function() {
    const listEl = document.getElementById('unpaidCreditList');
    const histEl = document.getElementById('creditHistoryListDisplay');
    const totalDebtEl = document.getElementById('totalUnpaidDebt');
    if(!listEl) return;

    const searchVal = (document.getElementById('searchUnpaidCredit')?.value || '').toLowerCase();
    const branchFilter = getSelectedBranch();

    let customerDebts = {};
    allSales.forEach(s => {
        if(branchFilter !== 'all' && s.branch !== branchFilter) return;
        const paid = s.paidAmount !== undefined ? s.paidAmount : s.total;
        const unpaid = s.total - paid;
        if(unpaid > 0 && s.customer && s.customer !== 'Walk-in') {
            customerDebts[s.customer] = (customerDebts[s.customer] || 0) + unpaid;
        }
    });

    allCreditPayments.forEach(cp => {
        if(branchFilter !== 'all' && cp.branch !== branchFilter) return;
        if(cp.customer && customerDebts[cp.customer]) {
            customerDebts[cp.customer] -= (cp.amount || 0);
        }
    });

    let totalDebt = 0; let html = '';
    Object.keys(customerDebts).forEach(cust => {
        const debt = customerDebts[cust];
        if(debt > 0.01) {
            totalDebt += debt;
            if(!searchVal || cust.toLowerCase().includes(searchVal)) {
                html += `<div style="display:flex; justify-content:space-between; align-items:center; padding:12px; border:1px solid var(--border); border-radius:8px; margin-bottom:8px; background:var(--bg);"><div><strong style="font-size:15px; color:var(--text-main); cursor:pointer; text-decoration:underline;" onclick="showCustomerProfile('${cust}')">👤 ${cust}</strong></div><div style="font-size:16px; font-weight:800; color:#ef4444;">${debt.toFixed(2)} ETB</div></div>`;
            }
        }
    });

    if(totalDebtEl) totalDebtEl.innerText = `${totalDebt.toFixed(2)} ETB`;
    listEl.innerHTML = html || '<p style="text-align:center; padding:15px; color:var(--text-muted);">No unpaid credits found.</p>';

    if(histEl) {
        let filteredHist = allCreditPayments.filter(cp => branchFilter === 'all' || cp.branch === branchFilter);
        filteredHist.sort((a,b) => new Date(b.date) - new Date(a.date));
        if(filteredHist.length === 0) histEl.innerHTML = '<p style="text-align:center; padding:15px; color:var(--text-muted);">No payment history.</p>';
        else {
            histEl.innerHTML = `<table class="data-table"><thead><tr><th>Date</th><th>Customer</th><th>Branch</th><th>Amount Paid</th></tr></thead><tbody>` + filteredHist.map(cp => `<tr><td>${cp.date}</td><td><strong>${cp.customer}</strong></td><td>${cp.branch || 'Main'}</td><td style="color:#10b981; font-weight:bold;">+${cp.amount.toFixed(2)}</td></tr>`).join('') + `</tbody></table>`;
        }
    }
};

window.addCreditPayment = async function() {
    const branch = requireSpecificBranch('የክሬዲት ክፍያ ለመመዝገብ');
    if (!branch) return;
    const customer = document.getElementById('creditCustomerSelect').value;
    const date = document.getElementById('creditDate').value;
    const amount = parseFloat(document.getElementById('creditAmount').value);

    if(!customer || !date || isNaN(amount) || amount <= 0) { alert('Please fill all fields'); return; }
    try {
        await addDoc(collection(db, 'creditPayments'), { customer, branch, date, amount, createdAt: serverTimestamp(), pharmacyId: currentUserPharmacyId });
        logActivity(`recorded credit payment of ${amount.toFixed(2)} ETB from ${customer}`);
        alert('✅ Payment Recorded!');
        document.getElementById('creditAmount').value = '';
    } catch(e) { alert('Error: ' + e.message); }
};

// ==========================================
// 📱 UNIVERSAL MOBILE COLLAPSE HELPER
// ==========================================
function applyUniversalMobileCollapse() {
    if (window.innerWidth > 768) return;
    document.querySelectorAll('.data-table').forEach((table, idx) => {
        if (table.dataset.mobileWrapped) return;
        table.dataset.mobileWrapped = 'true';
    });
}
// =====================================================================
// 🏭 SUPPLIER CREDIT & ACCOUNTS PAYABLE MODULE
// =====================================================================
let allSuppliers = [], allPurchases = [], allSupplierPayments = [];
let unsubSuppliers = null, unsubPurchases = null, unsubSupplierPayments = null;

function setupSupplierListeners() {
    if (!currentUserPharmacyId) return;
    if (unsubSuppliers) unsubSuppliers();
    if (unsubPurchases) unsubPurchases();
    if (unsubSupplierPayments) unsubSupplierPayments();

    unsubSuppliers = onSnapshot(
        query(collection(db, 'suppliers'), where('pharmacyId', '==', currentUserPharmacyId)),
        (snap) => {
            allSuppliers = snap.docs.map(d => ({ id: d.id, ...d.data() }))
                .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
            populateSupplierDropdowns();
            renderSuppliersList();
            renderSupplierDashboard();
        }
    );

    unsubPurchases = onSnapshot(
        query(collection(db, 'purchases'), where('pharmacyId', '==', currentUserPharmacyId)),
        (snap) => {
            allPurchases = snap.docs.map(d => ({ id: d.id, ...d.data() }))
                .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
            renderSuppliersList();
            renderSupplierDashboard();
        }
    );

    unsubSupplierPayments = onSnapshot(
        query(collection(db, 'supplierPayments'), where('pharmacyId', '==', currentUserPharmacyId)),
        (snap) => {
            allSupplierPayments = snap.docs.map(d => ({ id: d.id, ...d.data() }))
                .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
            renderSupplierPaymentsHistory();
            renderSuppliersList();
            renderSupplierDashboard();
        }
    );
}

function getSupplierLedgerStats(supplierId) {
    const sup = allSuppliers.find(s => s.id === supplierId);
    const opening = Number(sup?.openingBalance || 0);
    const purchases = allPurchases.filter(p => p.supplierId === supplierId);
    const payments = allSupplierPayments.filter(p => p.supplierId === supplierId);
    const totalPurchases = purchases.reduce((sum, p) => sum + Number(p.totalAmount || 0), 0);
    const paidAtPurchase = purchases.reduce((sum, p) => sum + Number(p.initialPaidAmount ?? p.amountPaid ?? 0), 0);
    const totalPayments = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const currentBalance = Math.max(0, opening + totalPurchases - paidAtPurchase - totalPayments);
    return { opening, totalPurchases, totalPaid: paidAtPurchase + totalPayments, totalPayments, currentBalance, purchases, payments };
}

function populateSupplierDropdowns() {
    const opts = '<option value="">-- Select Supplier --</option>' +
        allSuppliers.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
    ['purSupplierSelect', 'paySupplierSelect'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const prev = el.value;
        el.innerHTML = opts;
        if (prev && allSuppliers.some(s => s.id === prev)) el.value = prev;
    });
    const dashSel = document.getElementById('supDashSupplierFilter');
    if (dashSel) {
        const prev = dashSel.value || 'all';
        dashSel.innerHTML = '<option value="all">🏭 All Suppliers</option>' +
            allSuppliers.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
        dashSel.value = (prev === 'all' || allSuppliers.some(s => s.id === prev)) ? prev : 'all';
    }
}

window.resetSupplierForm = function() {
    document.getElementById('editSupplierId').value = '';
    document.getElementById('supName').value = '';
    document.getElementById('supPhone').value = '';
    document.getElementById('supAddress').value = '';
    document.getElementById('supOpeningBalance').value = '';
    document.getElementById('supFormTitle').innerText = 'Add / Edit Supplier';
    document.getElementById('btnSaveSupplier').innerText = '💾 Save Supplier';
    document.getElementById('btnCancelSupEdit').style.display = 'none';
};

window.saveSupplier = async function() {
    const id = document.getElementById('editSupplierId').value;
    const name = document.getElementById('supName').value.trim();
    const phone = document.getElementById('supPhone').value.trim();
    const address = document.getElementById('supAddress').value.trim();
    const openingBalance = Math.max(0, parseFloat(document.getElementById('supOpeningBalance').value) || 0);
    if (!name) { alert('⚠️ Supplier name is required.'); return; }

    try {
        if (id) {
            await updateDoc(doc(db, 'suppliers', id), {
                name, phone, address, openingBalance, updatedAt: serverTimestamp()
            });
            showToast('✅ Supplier updated!');
        } else {
            await addDoc(collection(db, 'suppliers'), {
                pharmacyId: currentUserPharmacyId,
                name, phone, address, openingBalance,
                currentBalance: openingBalance,
                totalPurchases: 0, totalPayments: 0,
                createdAt: serverTimestamp(), updatedAt: serverTimestamp()
            });
            showToast('✅ Supplier added!');
        }
        resetSupplierForm();
    } catch (e) { alert('Error: ' + e.message); }
};

window.editSupplier = function(id) {
    const s = allSuppliers.find(x => x.id === id);
    if (!s) return;
    document.getElementById('editSupplierId').value = s.id;
    document.getElementById('supName').value = s.name || '';
    document.getElementById('supPhone').value = s.phone || '';
    document.getElementById('supAddress').value = s.address || '';
    document.getElementById('supOpeningBalance').value = s.openingBalance || 0;
    document.getElementById('supFormTitle').innerText = '✏️ Edit Supplier';
    document.getElementById('btnSaveSupplier').innerText = '💾 Update Supplier';
    document.getElementById('btnCancelSupEdit').style.display = 'inline-block';
    document.getElementById('supFormTitle').scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.viewSupplierDetails = function(id) {
    const s = allSuppliers.find(x => x.id === id);
    if (!s) return;
    const stats = getSupplierLedgerStats(id);
    document.getElementById('supModalTitle').innerText = `🏭 ${s.name}`;
    const purchHtml = stats.purchases.length === 0 ? '<p style="color:var(--text-muted); font-size:13px;">No purchases yet.</p>' :
        `<table class="data-table"><thead><tr><th>Date</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody>` +
        stats.purchases.map(p => {
            const cls = p.paymentStatus === 'Paid' ? 'status-paid' : (p.paymentStatus === 'Partial' ? 'status-partial' : 'status-unpaid');
            return `<tr><td>${p.date}</td><td>${Number(p.totalAmount||0).toFixed(2)}</td><td>${Number(p.amountPaid||0).toFixed(2)}</td><td>${Number(p.outstandingBalance||0).toFixed(2)}</td><td><span class="status-badge ${cls}">${p.paymentStatus}</span></td></tr>`;
        }).join('') + `</tbody></table>`;
    const payHtml = stats.payments.length === 0 ? '<p style="color:var(--text-muted); font-size:13px;">No payments yet.</p>' :
        `<table class="data-table"><thead><tr><th>Date</th><th>Method</th><th>Amount</th><th>Note</th></tr></thead><tbody>` +
        stats.payments.map(p => `<tr><td>${p.date}</td><td>${p.paymentMethod}</td><td style="color:#059669; font-weight:700;">${Number(p.amount||0).toFixed(2)}</td><td>${p.note||'-'}</td></tr>`).join('') + `</tbody></table>`;
    document.getElementById('supModalBody').innerHTML = `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px; margin-bottom:16px;">
            <div class="summary-box blue" style="margin:0; padding:12px;"><div class="label">Purchases</div><div class="value" style="font-size:17px;">${stats.totalPurchases.toFixed(2)}</div></div>
            <div class="summary-box green" style="margin:0; padding:12px;"><div class="label">Total Paid</div><div class="value" style="font-size:17px;">${stats.totalPaid.toFixed(2)}</div></div>
            <div class="summary-box red" style="margin:0; padding:12px;"><div class="label">Outstanding</div><div class="value" style="font-size:17px;">${stats.currentBalance.toFixed(2)}</div></div>
        </div>
        <p style="font-size:13px; color:var(--text-muted); margin-bottom:14px;">📞 ${s.phone || '-'} &nbsp;|&nbsp; 📍 ${s.address || '-'}</p>
        <h4 style="margin-bottom:8px;">🛒 Purchase History</h4>${purchHtml}
        <h4 style="margin:16px 0 8px;">💵 Payment History</h4>${payHtml}
    `;
    document.getElementById('supplierDetailsModal').classList.add('open');
};

window.renderSuppliersList = function() {
    const wrap = document.getElementById('suppliersTableWrapper');
    if (!wrap) return;
    const search = (document.getElementById('searchSupplierInput')?.value || '').toLowerCase();
    const filter = document.getElementById('filterSupplierBalance')?.value || 'all';

    let rows = allSuppliers.map(s => ({ ...s, stats: getSupplierLedgerStats(s.id) })).filter(s => {
        const matchSearch = (s.name||'').toLowerCase().includes(search) || (s.phone||'').toLowerCase().includes(search);
        if (!matchSearch) return false;
        if (filter === 'owing') return s.stats.currentBalance > 0.01;
        if (filter === 'settled') return s.stats.currentBalance <= 0.01;
        return true;
    });

    if (rows.length === 0) {
        wrap.innerHTML = '<p style="text-align:center; color:var(--text-muted); padding:20px;">No suppliers found.</p>';
        return;
    }

    wrap.innerHTML = `<table class="data-table"><thead><tr><th>Supplier</th><th>Phone</th><th>Purchases</th><th>Paid</th><th>Outstanding</th><th>Action</th></tr></thead><tbody>` +
        rows.map(s => `<tr>
            <td><strong>${s.name}</strong></td>
            <td>${s.phone || '-'}</td>
            <td>${s.stats.totalPurchases.toFixed(2)}</td>
            <td style="color:#059669;">${s.stats.totalPaid.toFixed(2)}</td>
            <td style="color:${s.stats.currentBalance > 0 ? '#dc2626' : '#059669'}; font-weight:800;">${s.stats.currentBalance.toFixed(2)} ETB</td>
            <td>
                <button class="action-btn btn-edit" onclick="viewSupplierDetails('${s.id}')">👁️ View</button>
                <button class="action-btn btn-edit" onclick="editSupplier('${s.id}')">✏️ Edit</button>
            </td>
        </tr>`).join('') + `</tbody></table>`;
};

// Multi-item Purchase Form
window.addPurchaseLineRow = function() {
    const container = document.getElementById('purchaseLinesContainer');
    if (!container) return;
    const rowId = 'pline_' + Date.now() + Math.floor(Math.random() * 1000);
    const html = `
        <div class="purchase-line-row" id="${rowId}">
            <input type="text" class="pl-name" placeholder="Medicine name *">
            <input type="text" class="pl-batch" placeholder="Batch no *">
            <input type="date" class="pl-expiry" title="Expiry Date">
            <input type="number" class="pl-qty" placeholder="Qty" min="1" value="1" oninput="recalcPurchaseTotals()">
            <input type="number" class="pl-cost" placeholder="Unit Cost" min="0" step="0.01" oninput="recalcPurchaseTotals()">
            <input type="number" class="pl-price" placeholder="Sell Price" min="0" step="0.01">
            <div class="purchase-line-total pl-total">0.00</div>
            <button type="button" class="action-btn btn-delete" onclick="document.getElementById('${rowId}').remove(); recalcPurchaseTotals();">×</button>
        </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
};

window.recalcPurchaseTotals = function() {
    let total = 0;
    document.querySelectorAll('#purchaseLinesContainer .purchase-line-row').forEach(row => {
        const qty = parseFloat(row.querySelector('.pl-qty')?.value) || 0;
        const cost = parseFloat(row.querySelector('.pl-cost')?.value) || 0;
        const line = qty * cost;
        total += line;
        const tEl = row.querySelector('.pl-total');
        if (tEl) tEl.innerText = line.toFixed(2);
    });
    const paid = parseFloat(document.getElementById('purAmountPaid')?.value) || 0;
    const outstanding = Math.max(0, total - paid);
    let status = 'Unpaid', cls = 'status-unpaid';
    if (total > 0 && paid >= total) { status = 'Paid'; cls = 'status-paid'; }
    else if (paid > 0 && paid < total) { status = 'Partial'; cls = 'status-partial'; }

    const totEl = document.getElementById('purTotalAmount');
    if (totEl) totEl.innerText = `${total.toFixed(2)} ETB`;
    const outEl = document.getElementById('purOutstandingDisplay');
    if (outEl) outEl.innerHTML = `${outstanding.toFixed(2)} ETB <span class="status-badge ${cls}">${status}</span>`;
};

window.resetPurchaseForm = function() {
    const c = document.getElementById('purchaseLinesContainer');
    if (c) c.innerHTML = '';
    addPurchaseLineRow();
    const paid = document.getElementById('purAmountPaid'); if (paid) paid.value = '0';
    const notes = document.getElementById('purNotes'); if (notes) notes.value = '';
    recalcPurchaseTotals();
};

window.saveSupplierPurchase = async function() {
    const branch = requireSpecificBranch('ግዢ ለመመዝገብ');
    if (!branch) return;
    const supplierId = document.getElementById('purSupplierSelect').value;
    const date = document.getElementById('purDate').value || new Date().toISOString().split('T')[0];
    const paymentMethod = document.getElementById('purPaymentMethod').value || 'Cash';
    const notes = document.getElementById('purNotes').value.trim();
    const amountPaid = parseFloat(document.getElementById('purAmountPaid').value) || 0;

    if (!supplierId) { alert('⚠️ Please select a supplier.'); return; }
    const supplier = allSuppliers.find(s => s.id === supplierId);
    const rows = document.querySelectorAll('#purchaseLinesContainer .purchase-line-row');
    if (rows.length === 0) { alert('⚠️ Add at least one medicine line.'); return; }

    let items = [], totalAmount = 0;
    for (const row of rows) {
        const name = row.querySelector('.pl-name').value.trim();
        const batch = row.querySelector('.pl-batch').value.trim() || '-';
        const expiry = row.querySelector('.pl-expiry').value || '-';
        const qty = parseInt(row.querySelector('.pl-qty').value, 10) || 0;
        const unitCost = parseFloat(row.querySelector('.pl-cost').value) || 0;
        const sellingPrice = parseFloat(row.querySelector('.pl-price').value) || 0;
        if (!name || qty <= 0 || unitCost < 0) { alert('⚠️ Please enter valid medicine name, quantity (>0), and unit cost.'); return; }
        const lineTotal = qty * unitCost;
        totalAmount += lineTotal;
        items.push({ name, batch, expiry, quantity: qty, unitCost, sellingPrice, lineTotal });
    }

    if (amountPaid < 0 || amountPaid > totalAmount) {
        alert('⚠️ Amount paid must be between 0 and the total purchase amount.');
        return;
    }

    const outstandingBalance = Math.max(0, totalAmount - amountPaid);
    const paymentStatus = outstandingBalance === 0 ? 'Paid' : (amountPaid > 0 ? 'Partial' : 'Unpaid');

    try {
        const batchWriter = writeBatch(db);
        const savedItems = [];

        for (const item of items) {
            const existing = allMedicines.find(m =>
                (m.name || '').toLowerCase() === item.name.toLowerCase() &&
                (m.batch || '-').toLowerCase() === item.batch.toLowerCase() &&
                m.branch === branch &&
                (m.expiry || '-') === item.expiry
            );
            let medId;
            if (existing) {
                medId = existing.id;
                batchWriter.update(doc(db, 'medicines', existing.id), {
                    quantity: increment(item.quantity),
                    cost: item.unitCost,
                    price: item.sellingPrice > 0 ? item.sellingPrice : existing.price,
                    supplier: supplier?.name || existing.supplier
                });
            } else {
                const newMedRef = doc(collection(db, 'medicines'));
                medId = newMedRef.id;
                batchWriter.set(newMedRef, {
                    pharmacyId: currentUserPharmacyId, branch,
                    type: 'medicine', category: 'General', subcategory: '',
                    name: item.name, batch: item.batch, expiry: item.expiry,
                    supplier: supplier?.name || '-',
                    cost: item.unitCost, price: item.sellingPrice || item.unitCost,
                    quantity: item.quantity, createdAt: serverTimestamp()
                });
            }
            savedItems.push({ ...item, medicineId: medId });

            const histRef = doc(collection(db, 'purchaseHistory'));
            batchWriter.set(histRef, {
                pharmacyId: currentUserPharmacyId, branch, medicineId: medId,
                name: item.name, batch: item.batch, expiry: item.expiry,
                supplier: supplier?.name || '-', supplierId,
                addedQty: item.quantity, cost: item.unitCost, price: item.sellingPrice || item.unitCost,
                date, createdAt: serverTimestamp(), type: 'Supplier Purchase'
            });
        }

        const purchaseRef = doc(collection(db, 'purchases'));
        batchWriter.set(purchaseRef, {
            pharmacyId: currentUserPharmacyId, supplierId, supplierName: supplier?.name || '-',
            branch, date, items: savedItems, totalAmount,
            initialPaidAmount: amountPaid, amountPaid, outstandingBalance,
            paymentStatus, paymentMethod: amountPaid > 0 ? paymentMethod : 'None',
            notes, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        });

        await batchWriter.commit();
        logActivity(`recorded supplier purchase from ${supplier?.name} (${totalAmount.toFixed(2)} ETB, ${paymentStatus})`);
        showToast('✅ Purchase saved & stock updated immediately!');
        resetPurchaseForm();
    } catch (e) { alert('Error saving purchase: ' + e.message); }
};

// Supplier Payments with FIFO Allocation
window.onPaySupplierChange = function() {
    const id = document.getElementById('paySupplierSelect')?.value;
    const info = document.getElementById('paySupplierBalanceInfo');
    if (!info) return;
    if (!id) { info.innerText = ''; return; }
    const stats = getSupplierLedgerStats(id);
    info.innerText = `Current Outstanding Balance: ${stats.currentBalance.toFixed(2)} ETB`;
};

window.saveSupplierPayment = async function() {
    const supplierId = document.getElementById('paySupplierSelect').value;
    const date = document.getElementById('paySupplierDate').value || new Date().toISOString().split('T')[0];
    const amount = parseFloat(document.getElementById('paySupplierAmount').value) || 0;
    const paymentMethod = document.getElementById('paySupplierMethod').value || 'Cash';
    const note = document.getElementById('paySupplierNote').value.trim();

    if (!supplierId || amount <= 0) { alert('⚠️ Select a supplier and enter a valid payment amount (> 0).'); return; }
    const supplier = allSuppliers.find(s => s.id === supplierId);

    // FIFO allocation across oldest unpaid/partial purchases
    let remaining = amount;
    const openPurchases = allPurchases
        .filter(p => p.supplierId === supplierId && Number(p.outstandingBalance || 0) > 0.009)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const allocations = [];
    const batchWriter = writeBatch(db);

    for (const p of openPurchases) {
        if (remaining <= 0) break;
        const due = Number(p.outstandingBalance || 0);
        const apply = Math.min(due, remaining);
        const newPaid = Number(p.amountPaid || 0) + apply;
        const newOut = Math.max(0, Number(p.totalAmount || 0) - newPaid);
        const newStatus = newOut <= 0.009 ? 'Paid' : 'Partial';
        batchWriter.update(doc(db, 'purchases', p.id), {
            amountPaid: newPaid, outstandingBalance: newOut,
            paymentStatus: newStatus, updatedAt: serverTimestamp()
        });
        allocations.push({ purchaseId: p.id, purchaseDate: p.date, amountApplied: apply });
        remaining -= apply;
    }

    const payRef = doc(collection(db, 'supplierPayments'));
    batchWriter.set(payRef, {
        pharmacyId: currentUserPharmacyId, supplierId, supplierName: supplier?.name || '-',
        date, amount, paymentMethod, note, allocations, createdAt: serverTimestamp()
    });

    try {
        await batchWriter.commit();
        logActivity(`paid ${amount.toFixed(2)} ETB to supplier ${supplier?.name} (${paymentMethod})`);
        showToast('✅ Supplier payment recorded (FIFO allocated)!');
        document.getElementById('paySupplierAmount').value = '';
        document.getElementById('paySupplierNote').value = '';
        onPaySupplierChange();
    } catch (e) { alert('Error recording payment: ' + e.message); }
};

window.renderSupplierPaymentsHistory = function() {
    const wrap = document.getElementById('supplierPaymentsTableWrapper');
    if (!wrap) return;
    if (allSupplierPayments.length === 0) {
        wrap.innerHTML = '<p style="text-align:center; color:var(--text-muted); padding:20px;">No supplier payments recorded yet.</p>';
        return;
    }
    wrap.innerHTML = `<table class="data-table"><thead><tr><th>Date</th><th>Supplier</th><th>Method</th><th>Amount</th><th>Allocated To</th><th>Note</th></tr></thead><tbody>` +
        allSupplierPayments.map(p => {
            const allocTxt = (p.allocations || []).map(a => `${a.purchaseDate}: ${Number(a.amountApplied).toFixed(2)}`).join('<br>') || 'Opening/General';
            return `<tr><td>${p.date}</td><td><strong>${p.supplierName}</strong></td><td>${p.paymentMethod}</td><td style="color:#059669; font-weight:800;">${Number(p.amount||0).toFixed(2)} ETB</td><td style="font-size:11px;">${allocTxt}</td><td>${p.note||'-'}</td></tr>`;
        }).join('') + `</tbody></table>`;
};

window.renderSupplierDashboard = function() {
    const supFilter = document.getElementById('supDashSupplierFilter')?.value || 'all';
    const startDate = document.getElementById('supDashStartDate')?.value || '';
    const endDate = document.getElementById('supDashEndDate')?.value || '';

    const filtPurch = allPurchases.filter(p =>
        (supFilter === 'all' || p.supplierId === supFilter) &&
        (!startDate || p.date >= startDate) &&
        (!endDate || p.date <= endDate)
    );
    const filtPay = allSupplierPayments.filter(p =>
        (supFilter === 'all' || p.supplierId === supFilter) &&
        (!startDate || p.date >= startDate) &&
        (!endDate || p.date <= endDate)
    );

    const totalPurchases = filtPurch.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
    const totalPaidAtPurchase = filtPurch.reduce((s, p) => s + Number(p.initialPaidAmount ?? p.amountPaid ?? 0), 0);
    const totalPaidLater = filtPay.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalPaid = totalPaidAtPurchase + totalPaidLater;
    const totalDebt = allSuppliers
        .filter(s => supFilter === 'all' || s.id === supFilter)
        .reduce((sum, s) => sum + getSupplierLedgerStats(s.id).currentBalance, 0);
    const owingCount = allSuppliers.filter(s => getSupplierLedgerStats(s.id).currentBalance > 0.01).length;

    const k1 = document.getElementById('supKpiTotalPurchases'); if (k1) k1.innerText = `${totalPurchases.toFixed(2)} ETB`;
    const k2 = document.getElementById('supKpiTotalPaid'); if (k2) k2.innerText = `${totalPaid.toFixed(2)} ETB`;
    const k3 = document.getElementById('supKpiTotalDebt'); if (k3) k3.innerText = `${totalDebt.toFixed(2)} ETB`;
    const k4 = document.getElementById('supKpiOwingCount'); if (k4) k4.innerText = `${owingCount}`;

    const balEl = document.getElementById('supDashBalancesTable');
    if (balEl) {
        const owing = allSuppliers.map(s => ({ ...s, bal: getSupplierLedgerStats(s.id).currentBalance }))
            .filter(s => s.bal > 0.01).sort((a, b) => b.bal - a.bal);
        balEl.innerHTML = owing.length === 0 ? '<p style="color:var(--text-muted); font-size:13px;">No outstanding balances 🎉</p>' :
            `<table class="data-table"><thead><tr><th>Supplier</th><th>Balance</th></tr></thead><tbody>` +
            owing.map(s => `<tr><td><strong>${s.name}</strong></td><td style="color:#dc2626; font-weight:800;">${s.bal.toFixed(2)} ETB</td></tr>`).join('') + `</tbody></table>`;
    }

    const recPayEl = document.getElementById('supDashRecentPayments');
    if (recPayEl) {
        const recent = filtPay.slice(0, 5);
        recPayEl.innerHTML = recent.length === 0 ? '<p style="color:var(--text-muted); font-size:13px;">No recent payments.</p>' :
            `<table class="data-table"><thead><tr><th>Date</th><th>Supplier</th><th>Amount</th></tr></thead><tbody>` +
            recent.map(p => `<tr><td>${p.date}</td><td>${p.supplierName}</td><td style="color:#059669; font-weight:700;">${Number(p.amount||0).toFixed(2)}</td></tr>`).join('') + `</tbody></table>`;
    }

    const recPurEl = document.getElementById('supDashRecentPurchases');
    if (recPurEl) {
        const recent = filtPurch.slice(0, 5);
        recPurEl.innerHTML = recent.length === 0 ? '<p style="color:var(--text-muted); font-size:13px;">No recent purchases.</p>' :
            `<table class="data-table"><thead><tr><th>Date</th><th>Supplier</th><th>Total</th><th>Status</th></tr></thead><tbody>` +
            recent.map(p => {
                const cls = p.paymentStatus === 'Paid' ? 'status-paid' : (p.paymentStatus === 'Partial' ? 'status-partial' : 'status-unpaid');
                return `<tr><td>${p.date}</td><td>${p.supplierName}</td><td>${Number(p.totalAmount||0).toFixed(2)}</td><td><span class="status-badge ${cls}">${p.paymentStatus}</span></td></tr>`;
            }).join('') + `</tbody></table>`;
    }

    const unpEl = document.getElementById('supDashUnpaidPurchases');
    if (unpEl) {
        const unpaid = filtPurch.filter(p => Number(p.outstandingBalance || 0) > 0.01).slice(0, 8);
        unpEl.innerHTML = unpaid.length === 0 ? '<p style="color:var(--text-muted); font-size:13px;">All purchases settled 🎉</p>' :
            `<table class="data-table"><thead><tr><th>Date</th><th>Supplier</th><th>Due</th><th>Status</th></tr></thead><tbody>` +
            unpaid.map(p => {
                const cls = p.paymentStatus === 'Partial' ? 'status-partial' : 'status-unpaid';
                return `<tr><td>${p.date}</td><td>${p.supplierName}</td><td style="color:#dc2626; font-weight:700;">${Number(p.outstandingBalance||0).toFixed(2)}</td><td><span class="status-badge ${cls}">${p.paymentStatus}</span></td></tr>`;
            }).join('') + `</tbody></table>`;
    }
};

// Initialize dates & listener hook inside existing setupRealtimeListeners
const _origSetupRealtime = setupRealtimeListeners;
setupRealtimeListeners = function() {
    _origSetupRealtime();
    setupSupplierListeners();
    const today = new Date().toISOString().split('T')[0];
    const pd = document.getElementById('purDate'); if (pd && !pd.value) pd.value = today;
    const payd = document.getElementById('paySupplierDate'); if (payd && !payd.value) payd.value = today;
    const plc = document.getElementById('purchaseLinesContainer');
    if (plc && plc.children.length === 0) addPurchaseLineRow();
};
