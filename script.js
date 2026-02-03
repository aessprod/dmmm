// Placeholder SVG для демонстрации
const createPlaceholder = (text) => {
    const svg = `<svg width="1000" height="1333" xmlns="http://www.w3.org/2000/svg">
        <defs>
            <linearGradient id="grad${text.replace(/\s/g, '')}" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" style="stop-color:#8B0000;stop-opacity:1" />
                <stop offset="100%" style="stop-color:#5C0000;stop-opacity:1" />
            </linearGradient>
        </defs>
        <rect width="1000" height="1333" fill="url(#grad${text.replace(/\s/g, '')})"/>
        <text x="500" y="650" font-family="Arial, sans-serif" font-size="50" font-weight="bold" fill="white" text-anchor="middle">FLEEXSTORE</text>
        <text x="500" y="720" font-family="Arial, sans-serif" font-size="35" fill="rgba(255,255,255,0.9)" text-anchor="middle">${text}</text>
    </svg>`;
    return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
};

// Состояние приложения
let products = { jeans: [], zipHoodie: [] };
let cart = [];
let isAdmin = false;
let salesData = [];

// СКРЫТЫЙ ПАРОЛЬ АДМИНА (хеш SHA-256 от "admin123")
const ADMIN_PASSWORD_HASH = "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9";

// Функция хеширования пароля
async function hashPassword(password) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return hashHex;
}

// ============================================================
// SUPABASE ИНТЕГРАЦИЯ
// ============================================================

function waitForSupabase() {
    return new Promise((resolve) => {
        const checkSupabase = setInterval(() => {
            if (window.supabase) {
                clearInterval(checkSupabase);
                resolve();
            }
        }, 100);
    });
}

async function saveProductsToSupabase() {
    try {
        await waitForSupabase();
        console.log('💾 Сохранение товаров в Supabase...');
        
        // Удаляем все товары
        await window.supabase.from('products').delete().neq('id', 0);
        
        // Добавляем jeans
        for (const product of products.jeans) {
            await window.supabase.from('products').insert([{
                product_id: product.id,
                name: product.name,
                price: product.price,
                category: 'jeans',
                images: product.images
            }]);
        }
        
        // Добавляем zip-hoodie
        for (const product of products.zipHoodie) {
            await window.supabase.from('products').insert([{
                product_id: product.id,
                name: product.name,
                price: product.price,
                category: 'zip-hoodie',
                images: product.images
            }]);
        }
        
        console.log('✅ Товары сохранены');
    } catch (error) {
        console.error('❌ Ошибка сохранения:', error);
    }
}

async function loadProductsFromSupabase() {
    try {
        await waitForSupabase();
        
        const { data, error } = await window.supabase.from('products').select('*');
        
        if (error) throw error;
        
        if (data && data.length > 0) {
            products.jeans = [];
            products.zipHoodie = [];
            
            data.forEach(item => {
                const product = {
                    id: item.product_id,
                    name: item.name,
                    price: item.price,
                    category: item.category,
                    images: item.images
                };
                
                if (item.category === 'jeans') {
                    products.jeans.push(product);
                } else if (item.category === 'zip-hoodie') {
                    products.zipHoodie.push(product);
                }
            });
            
            console.log('✅ Товары загружены из Supabase');
        } else {
            products.jeans = [];
            products.zipHoodie = [];
        }
    } catch (error) {
        console.error('❌ Ошибка загрузки:', error);
        products.jeans = [];
        products.zipHoodie = [];
    }
}

async function subscribeToProducts() {
    try {
        await waitForSupabase();
        
        window.supabase
            .channel('products-changes')
            .on('postgres_changes', 
                { event: '*', schema: 'public', table: 'products' },
                async () => {
                    console.log('🔄 Товары обновлены');
                    await loadProductsFromSupabase();
                    displayProducts();
                    if (isAdmin) updateAdminPanel();
                }
            )
            .subscribe();
        
        console.log('✅ Подписка активна');
    } catch (error) {
        console.error('Ошибка подписки:', error);
    }
}

async function uploadImageToSupabase(file, productId, imageIndex) {
    try {
        await waitForSupabase();
        
        const timestamp = Date.now();
        const fileExt = file.name.split('.').pop();
        const fileName = `${productId}_${imageIndex}_${timestamp}.${fileExt}`;
        const filePath = `products/${fileName}`;
        
        const { error } = await window.supabase.storage
            .from('product-images')
            .upload(filePath, file, { cacheControl: '3600', upsert: false });
        
        if (error) throw error;
        
        const { data: urlData } = window.supabase.storage
            .from('product-images')
            .getPublicUrl(filePath);
        
        console.log(`✅ Изображение ${imageIndex} загружено`);
        return urlData.publicUrl;
    } catch (error) {
        console.error(`❌ Ошибка загрузки изображения:`, error);
        throw error;
    }
}

async function saveSaleToSupabase(saleData) {
    try {
        await waitForSupabase();
        await window.supabase.from('sales').insert([saleData]);
        console.log('✅ Заказ сохранен');
    } catch (error) {
        console.error('❌ Ошибка сохранения заказа:', error);
        throw error;
    }
}

async function loadSalesFromSupabase() {
    try {
        await waitForSupabase();
        
        const { data, error } = await window.supabase
            .from('sales')
            .select('*')
            .order('created_at', { ascending: false });
        
        if (error) throw error;
        salesData = data || [];
        console.log('✅ Заказы загружены');
    } catch (error) {
        console.error('❌ Ошибка загрузки заказов:', error);
        salesData = [];
    }
}

// ============================================================
// ГАЛЕРЕЯ НА КАРТОЧКАХ
// ============================================================

function createProductCard(product, category) {
    const placeholder = createPlaceholder(product.name);
    const uniqueId = `product-${product.id}-${category}`;
    
    return `
        <div class="product-card" id="${uniqueId}" data-product-id="${product.id}" data-category="${category}">
            <div class="product-gallery">
                <div class="product-images" data-current-index="0">
                    ${product.images.map((img) => `
                        <img src="${img}" alt="${product.name}" class="product-image" onerror="this.src='${placeholder}'">
                    `).join('')}
                </div>
                
                <button class="gallery-nav prev" onclick="event.stopPropagation(); navigateGallery('${uniqueId}', 'prev')">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="15 18 9 12 15 6"></polyline>
                    </svg>
                </button>
                
                <button class="gallery-nav next" onclick="event.stopPropagation(); navigateGallery('${uniqueId}', 'next')">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="9 18 15 12 9 6"></polyline>
                    </svg>
                </button>
                
                <div class="gallery-dots">
                    ${product.images.map((_, index) => `
                        <div class="gallery-dot ${index === 0 ? 'active' : ''}" data-index="${index}" onclick="event.stopPropagation(); setGalleryIndex('${uniqueId}', ${index})"></div>
                    `).join('')}
                </div>
            </div>
            
            <div class="product-card-info">
                <p class="product-name">${product.name}</p>
                <p class="product-card-price">${product.price}₽</p>
                
                <button class="add-to-cart-card-btn" onclick="event.stopPropagation(); addToCart(${product.id}, '${category}')">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="9" cy="21" r="1"></circle>
                        <circle cx="20" cy="21" r="1"></circle>
                        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
                    </svg>
                    В корзину
                </button>
            </div>
        </div>
    `;
}

// Навигация по галерее
window.navigateGallery = function(cardId, direction) {
    const card = document.getElementById(cardId);
    if (!card) return;
    
    const imagesContainer = card.querySelector('.product-images');
    const dots = card.querySelectorAll('.gallery-dot');
    
    let currentIndex = parseInt(imagesContainer.getAttribute('data-current-index'));
    const totalImages = dots.length;
    
    if (direction === 'prev') {
        currentIndex = (currentIndex - 1 + totalImages) % totalImages;
    } else {
        currentIndex = (currentIndex + 1) % totalImages;
    }
    
    imagesContainer.style.transform = `translateX(-${currentIndex * 100}%)`;
    imagesContainer.setAttribute('data-current-index', currentIndex);
    
    dots.forEach((dot, index) => {
        dot.classList.toggle('active', index === currentIndex);
    });
};

window.setGalleryIndex = function(cardId, index) {
    const card = document.getElementById(cardId);
    if (!card) return;
    
    const imagesContainer = card.querySelector('.product-images');
    const dots = card.querySelectorAll('.gallery-dot');
    
    imagesContainer.style.transform = `translateX(-${index * 100}%)`;
    imagesContainer.setAttribute('data-current-index', index);
    
    dots.forEach((dot, i) => {
        dot.classList.toggle('active', i === index);
    });
};

// ============================================================
// КОРЗИНА - НОВЫЙ ПОДХОД С ПРЯМЫМИ ФУНКЦИЯМИ
// ============================================================

window.addToCart = function(productId, category) {
    console.log('🛒 Добавление в корзину:', productId, category);
    
    let product = null;
    
    if (category === 'jeans') {
        product = products.jeans.find(p => p.id === productId);
    } else if (category === 'zip-hoodie') {
        product = products.zipHoodie.find(p => p.id === productId);
    }
    
    if (!product) {
        console.error('❌ Товар не найден:', productId, category);
        showNotification('Ошибка: товар не найден');
        return;
    }
    
    const existingItem = cart.find(item => item.id === product.id && item.category === category);
    
    if (existingItem) {
        showNotification('Товар уже в корзине!');
        return;
    }
    
    cart.push({
        id: product.id,
        name: product.name,
        price: product.price,
        image: product.images[0],
        category: category
    });
    
    updateCart();
    saveCart();
    showNotification('✅ Товар добавлен в корзину!');
    console.log('✅ Товар добавлен:', product.name);
};

window.removeFromCart = function(index) {
    cart.splice(index, 1);
    updateCart();
    saveCart();
    showNotification('Товар удален из корзины');
};

function updateCart() {
    const cartItems = document.getElementById('cartItems');
    const cartTotal = document.getElementById('cartTotal');
    const cartCount = document.getElementById('cartCount');
    
    if (!cartItems || !cartTotal || !cartCount) return;
    
    if (cart.length === 0) {
        cartItems.innerHTML = '<p style="color: var(--gray-text); padding: 20px; text-align: center;">Корзина пуста</p>';
        cartTotal.textContent = '0₽';
        cartCount.textContent = '0';
        return;
    }
    
    const placeholder = createPlaceholder('Cart');
    
    cartItems.innerHTML = cart.map((item, index) => `
        <div class="cart-item">
            <img src="${item.image}" alt="${item.name}" class="cart-item-image" onerror="this.src='${placeholder}'">
            <div class="cart-item-info">
                <p class="cart-item-name">${item.name}</p>
                <p class="cart-item-price">${item.price}₽</p>
            </div>
            <button class="cart-item-remove" onclick="removeFromCart(${index})">×</button>
        </div>
    `).join('');
    
    const total = cart.reduce((sum, item) => sum + item.price, 0);
    cartTotal.textContent = `${total}₽`;
    cartCount.textContent = cart.length;
}

function saveCart() {
    localStorage.setItem('fleexstore_cart', JSON.stringify(cart));
}

function loadCart() {
    const saved = localStorage.getItem('fleexstore_cart');
    if (saved) {
        cart = JSON.parse(saved);
        updateCart();
    }
}

function openCheckout() {
    if (cart.length === 0) {
        alert('Корзина пуста!');
        return;
    }
    
    const cartModal = document.getElementById('cartModal');
    const checkoutModal = document.getElementById('checkoutModal');
    
    if (cartModal) cartModal.classList.remove('active');
    if (checkoutModal) checkoutModal.classList.add('active');
}

async function processOrder(e) {
    e.preventDefault();
    
    const formData = new FormData(e.target);
    
    const orderData = {
        fullName: formData.get('fullName'),
        telegram: formData.get('telegram'),
        phone: formData.get('phone'),
        measurements: formData.get('measurements'),
        items: cart,
        total: cart.reduce((sum, item) => sum + item.price, 0),
        created_at: new Date().toISOString()
    };
    
    try {
        await saveSaleToSupabase(orderData);
        
        const message = `🛍️ НОВЫЙ ЗАКАЗ\n\n👤 Клиент: ${orderData.fullName}\n📱 Telegram: ${orderData.telegram}\n☎️ Телефон: ${orderData.phone}\n📏 Замеры: ${orderData.measurements}\n\n🛒 Товары:\n${cart.map(item => `• ${item.name} - ${item.price}₽`).join('\n')}\n\n💰 Итого: ${orderData.total}₽`;
        
        const telegramUrl = `https://t.me/flex_sn?text=${encodeURIComponent(message)}`;
        
        cart = [];
        saveCart();
        updateCart();
        
        const checkoutModal = document.getElementById('checkoutModal');
        if (checkoutModal) checkoutModal.classList.remove('active');
        
        showNotification('✅ Заказ оформлен!');
        
        setTimeout(() => window.open(telegramUrl, '_blank'), 2000);
        
        e.target.reset();
        
    } catch (error) {
        console.error('❌ Ошибка:', error);
        alert('Ошибка при оформлении заказа.');
    }
}

// ============================================================
// ПОИСК
// ============================================================

function searchProducts(query) {
    const searchResults = document.getElementById('searchResults');
    if (!searchResults) return;
    
    if (query.trim() === '') {
        searchResults.innerHTML = '';
        return;
    }
    
    const allProducts = [...products.jeans, ...products.zipHoodie];
    const filtered = allProducts.filter(p => 
        p.name.toLowerCase().includes(query.toLowerCase())
    );
    
    if (filtered.length === 0) {
        searchResults.innerHTML = '<p style="color: var(--gray-text); padding: 20px;">Ничего не найдено</p>';
    } else {
        searchResults.innerHTML = filtered.map(p => createProductCard(p, p.category)).join('');
    }
}

// ============================================================
// ОТОБРАЖЕНИЕ ТОВАРОВ
// ============================================================

function displayProducts() {
    const jeansGrid = document.getElementById('jeansGrid');
    const zipHoodieGrid = document.getElementById('zipHoodieGrid');
    
    if (!jeansGrid || !zipHoodieGrid) return;
    
    jeansGrid.innerHTML = products.jeans.map(p => createProductCard(p, 'jeans')).join('');
    zipHoodieGrid.innerHTML = products.zipHoodie.map(p => createProductCard(p, 'zip-hoodie')).join('');
    
    console.log('✅ Товары отображены');
}

// ============================================================
// АДМИН ПАНЕЛЬ
// ============================================================

async function openAdminPanel() {
    const password = prompt('Введите пароль администратора:');
    if (!password) return;
    
    const hash = await hashPassword(password);
    
    if (hash !== ADMIN_PASSWORD_HASH) {
        alert('Неверный пароль!');
        return;
    }
    
    isAdmin = true;
    await loadSalesFromSupabase();
    
    const adminPanel = document.getElementById('adminPanel');
    if (adminPanel) {
        adminPanel.classList.add('active');
        updateAdminPanel();
    }
}

function openProductAddModal() {
    const modal = document.getElementById('productAddModal');
    if (modal) modal.classList.add('active');
}

function closeProductAddModal() {
    const modal = document.getElementById('productAddModal');
    if (modal) modal.classList.remove('active');
    
    const form = document.getElementById('addProductForm');
    if (form) form.reset();
}

async function addNewProduct(e) {
    e.preventDefault();
    
    const formData = new FormData(e.target);
    const name = formData.get('productName');
    const price = parseInt(formData.get('productPrice'));
    const category = formData.get('productCategory');
    
    try {
        if (!name || !price || !category) throw new Error('Заполните все поля!');
        
        const image1 = formData.get('productImage1');
        const image2 = formData.get('productImage2');
        const image3 = formData.get('productImage3');
        
        if (!image1 || !image2 || !image3) throw new Error('Загрузите все 3 изображения!');
        
        const productId = Date.now();
        
        showNotification('⏳ Загрузка изображений...');
        
        const url1 = await uploadImageToSupabase(image1, productId, 1);
        const url2 = await uploadImageToSupabase(image2, productId, 2);
        const url3 = await uploadImageToSupabase(image3, productId, 3);
        
        const newProduct = {
            id: productId,
            name: name,
            price: price,
            category: category,
            images: [url1, url2, url3]
        };
        
        if (category === 'jeans') {
            products.jeans.push(newProduct);
        } else {
            products.zipHoodie.push(newProduct);
        }
        
        await saveProductsToSupabase();
        displayProducts();
        updateAdminPanel();
        closeProductAddModal();
        
        showNotification('✅ Товар добавлен!');
        
    } catch (error) {
        console.error('❌ Ошибка:', error);
        alert('Ошибка: ' + error.message);
    }
}

// НОВЫЙ МЕТОД УДАЛЕНИЯ С ПЕРЕЗАГРУЗКОЙ
window.deleteProductAdmin = async function(productId, category) {
    if (!confirm('Вы уверены, что хотите удалить этот товар?')) return;
    
    try {
        console.log('🗑️ Удаление товара:', productId, category);
        
        showNotification('⏳ Удаление товара...');
        
        // Удаляем из Supabase
        await waitForSupabase();
        const { error } = await window.supabase
            .from('products')
            .delete()
            .eq('product_id', productId)
            .eq('category', category);
        
        if (error) {
            console.error('Ошибка Supabase:', error);
            throw error;
        }
        
        console.log('✅ Товар удален из базы данных');
        
        // Удаляем из локального массива
        if (category === 'jeans') {
            products.jeans = products.jeans.filter(p => p.id !== productId);
        } else {
            products.zipHoodie = products.zipHoodie.filter(p => p.id !== productId);
        }
        
        showNotification('✅ Товар удален!');
        
        // Перезагружаем страницу через 1 секунду
        setTimeout(() => {
            window.location.reload();
        }, 1000);
        
    } catch (error) {
        console.error('❌ Ошибка удаления:', error);
        alert('Ошибка удаления товара: ' + error.message);
    }
};

function updateAdminPanel() {
    const salesStats = document.getElementById('salesStats');
    if (salesStats) {
        const totalSales = salesData.reduce((sum, sale) => sum + sale.total, 0);
        
        salesStats.innerHTML = `
            <p style="font-size: 18px; margin-bottom: 15px;">Всего заказов: <strong>${salesData.length}</strong></p>
            <p style="font-size: 18px; margin-bottom: 15px;">Общая сумма: <strong style="color: var(--primary-red);">${totalSales}₽</strong></p>
            <div style="max-height: 400px; overflow-y: auto; margin-top: 20px;">
                ${salesData.map(sale => `
                    <div style="background: var(--black); padding: 20px; border-radius: 12px; margin-bottom: 15px; border: 1px solid var(--border-color);">
                        <p><strong>Клиент:</strong> ${sale.fullName}</p>
                        <p><strong>Telegram:</strong> ${sale.telegram}</p>
                        <p><strong>Товары:</strong> ${sale.items.map(i => i.name).join(', ')}</p>
                        <p><strong>Сумма:</strong> ${sale.total}₽</p>
                        <p style="font-size: 12px; color: var(--gray-text); margin-top: 10px;">${new Date(sale.created_at).toLocaleString('ru-RU')}</p>
                    </div>
                `).join('')}
            </div>
        `;
    }
    
    const productsContainer = document.getElementById('adminProductsList');
    if (!productsContainer) return;
    
    const allProducts = [
        ...products.jeans.map(p => ({ ...p, categoryName: 'Jeans' })),
        ...products.zipHoodie.map(p => ({ ...p, categoryName: 'Zip-Hoodie' }))
    ];
    
    productsContainer.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 20px; margin-top: 20px;">
            ${allProducts.map(product => `
                <div style="background: var(--black); border-radius: 12px; overflow: hidden; border: 1px solid var(--border-color);">
                    <img src="${product.images[0]}" alt="${product.name}" style="width: 100%; height: 200px; object-fit: cover;">
                    <div style="padding: 15px;">
                        <p style="font-weight: 600; margin-bottom: 5px;">${product.name}</p>
                        <p style="color: var(--gray-text); font-size: 12px; margin-bottom: 5px;">${product.categoryName}</p>
                        <p style="color: var(--primary-red); font-size: 20px; margin-bottom: 10px;">${product.price}₽</p>
                        <button class="admin-delete-btn" onclick="deleteProductAdmin(${product.id}, '${product.category}')" style="width: 100%; padding: 8px; background: var(--primary-red); border: none; border-radius: 6px; color: white; cursor: pointer; font-weight: 600; transition: all 0.3s ease;">Удалить</button>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

// ============================================================
// ИНИЦИАЛИЗАЦИЯ
// ============================================================

async function init() {
    console.log('🚀 Инициализация FLEEXSTORE...');
    
    try {
        await loadProductsFromSupabase();
        displayProducts();
        await subscribeToProducts();
        loadCart();
        
        console.log('✅ Приложение готово к работе!');
    } catch (error) {
        console.error('❌ Ошибка инициализации:', error);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    // Модалы
    const searchBtn = document.getElementById('searchBtn');
    const cartBtn = document.getElementById('cartBtn');
    const closeSearch = document.getElementById('closeSearch');
    const closeCart = document.getElementById('closeCart');
    const closeCheckout = document.getElementById('closeCheckout');
    
    if (searchBtn) searchBtn.addEventListener('click', () => document.getElementById('searchModal')?.classList.add('active'));
    if (cartBtn) cartBtn.addEventListener('click', () => document.getElementById('cartModal')?.classList.add('active'));
    if (closeSearch) closeSearch.addEventListener('click', () => document.getElementById('searchModal')?.classList.remove('active'));
    if (closeCart) closeCart.addEventListener('click', () => document.getElementById('cartModal')?.classList.remove('active'));
    if (closeCheckout) closeCheckout.addEventListener('click', () => document.getElementById('checkoutModal')?.classList.remove('active'));
    
    // Поиск
    const searchInput = document.getElementById('searchInput');
    if (searchInput) searchInput.addEventListener('input', (e) => searchProducts(e.target.value));
    
    // Корзина
    const checkoutBtn = document.getElementById('checkoutBtn');
    const orderForm = document.getElementById('orderForm');
    if (checkoutBtn) checkoutBtn.addEventListener('click', openCheckout);
    if (orderForm) orderForm.addEventListener('submit', processOrder);
    
    // Админ
    const adminLoginBtn = document.getElementById('adminLoginBtn');
    const closeAdmin = document.getElementById('closeAdmin');
    const addProductBtn = document.getElementById('addProductBtn');
    const closeProductAdd = document.getElementById('closeProductAdd');
    const addProductForm = document.getElementById('addProductForm');
    
    if (adminLoginBtn) adminLoginBtn.addEventListener('click', openAdminPanel);
    if (closeAdmin) closeAdmin.addEventListener('click', () => document.getElementById('adminPanel')?.classList.remove('active'));
    if (addProductBtn) addProductBtn.addEventListener('click', openProductAddModal);
    if (closeProductAdd) closeProductAdd.addEventListener('click', closeProductAddModal);
    if (addProductForm) addProductForm.addEventListener('submit', addNewProduct);
    
    // Закрытие по клику вне модала
    document.querySelectorAll('.search-modal, .cart-modal, .checkout-modal, .product-add-modal').forEach(modal => {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.classList.remove('active');
        });
    });
    
    init();
});

function showNotification(message) {
    const notification = document.createElement('div');
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        top: 100px;
        right: 20px;
        background: var(--primary-red);
        color: white;
        padding: 15px 25px;
        border-radius: 12px;
        z-index: 10000;
        font-weight: 600;
        box-shadow: 0 10px 30px rgba(139, 0, 0, 0.5);
        animation: slideIn 0.3s ease;
    `;
    
    document.body.appendChild(notification);
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
    .admin-delete-btn:hover {
        background: var(--blood-red) !important;
        transform: translateY(-2px);
        box-shadow: 0 5px 15px rgba(139, 0, 0, 0.4);
    }
`;
document.head.appendChild(style);

console.log('✅ FLEEXSTORE скрипт загружен');
