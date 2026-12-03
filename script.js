/* Dream Walls Studio storefront interactions. */
(() => {
  "use strict";
  const cards = [...document.querySelectorAll(".product-card")];
  const catalogCards = [...document.querySelectorAll("#product-grid .product-card")];
  const products = catalogCards.map(card => ({
    id: String(card.dataset.id),
    title: card.dataset.name,
    price: Number(card.dataset.price),
    tags: card.dataset.tags.toLowerCase().split(/\s+/).filter(Boolean),
    card
  }));
  const cartKey = "dreamwalls-demo-cart-v1";
  const fmt = amount => new Intl.NumberFormat("en-US", {style:"currency",currency:"USD"}).format(amount);
  const cartDialog = document.querySelector("#cart-dialog");
  const infoDialog = document.querySelector("#info-dialog");
  const count = document.querySelector("#cart-count");
  const cartItems = document.querySelector("#cart-items");
  const cartTotal = document.querySelector("#cart-total");
  const checkoutStart = document.querySelector("#checkout-start");
  const checkoutForm = document.querySelector("#checkout-form");
  const checkoutSubmit = document.querySelector("#checkout-submit");
  const checkoutStatus = document.querySelector("#checkout-status");
  const search = document.querySelector("#wallpaper-search");
  const status = document.querySelector("#catalog-status");
  const reset = document.querySelector("#reset-filter");
  const toast = document.querySelector("#store-toast");
  let activeFilter = "";
  let searchText = "";
  let cart = {};
  let toastTimer;
  let checkoutPending = false;
  try {
    const stored = JSON.parse(localStorage.getItem(cartKey) || "{}");
    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      for (const product of products) {
        const value = stored[product.id];
        if (Number.isInteger(value) && value > 0 && value <= 99) cart[product.id] = value;
      }
    }
  } catch (_) { cart = {}; }

  const save = () => {
    try { localStorage.setItem(cartKey, JSON.stringify(cart)); } catch (_) { /* local storage unavailable */ }
  };
  const notice = message => {
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("visible"), 3000);
  };
  const displayDialog = dialog => {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  };
  const closeDialog = dialog => {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  };
  const renderCart = () => {
    const quantity = Object.values(cart).reduce((a,b) => a + b, 0);
    count.textContent = String(quantity);
    checkoutStart.disabled = !quantity || checkoutPending;
    cards.forEach(card => card.querySelectorAll(".product-actions button").forEach(button => {
      button.disabled = checkoutPending;
    }));
    if (!quantity) checkoutForm.hidden = true;
    document.querySelector(".cart").setAttribute("aria-label", `Open shopping cart, ${quantity} item${quantity === 1 ? "" : "s"}`);
    cartItems.replaceChildren();
    let total = 0;
    for (const item of products) {
      const qty = cart[item.id] || 0;
      if (!qty) continue;
      total += item.price * qty;
      const line = document.createElement("div");
      line.className = "cart-line";
      const description = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = item.title;
      const price = document.createElement("p");
      price.textContent = `${fmt(item.price)} / roll`;
      description.append(title, price);
      const actions = document.createElement("div");
      actions.className = "quantity-controls";
      const minus = document.createElement("button");
      minus.type = "button"; minus.textContent = "−";
      minus.disabled = checkoutPending;
      minus.setAttribute("aria-label", `Remove one ${item.title}`);
      minus.addEventListener("click", () => update(item.id, -1));
      const amount = document.createElement("span");
      amount.textContent = String(qty);
      const plus = document.createElement("button");
      plus.type = "button"; plus.textContent = "+";
      plus.setAttribute("aria-label", `Add one ${item.title}`);
      plus.disabled = checkoutPending || qty >= 99;
      plus.addEventListener("click", () => update(item.id, 1));
      const remove = document.createElement("button");
      remove.className = "remove-item"; remove.type = "button";
      remove.textContent = "Remove";
      remove.disabled = checkoutPending;
      remove.addEventListener("click", () => { delete cart[item.id]; save(); renderCart(); });
      actions.append(minus, amount, plus, remove);
      line.append(description, actions);
      cartItems.append(line);
    }
    if (!quantity) {
      const empty = document.createElement("p");
      empty.className = "empty-cart";
      empty.textContent = "Your cart is empty. Browse the wallpaper collection to add items.";
      cartItems.append(empty);
    }
    cartTotal.textContent = fmt(total);
  };
  const update = (id, difference) => {
    if (checkoutPending) return;
    const product = products.find(p => p.id === id);
    if (!product) return;
    const next = Math.min(99, Math.max(0, (cart[id] || 0) + difference));
    if (!next) delete cart[id];
    else cart[id] = next;
    save();
    renderCart();
  };
  const renderCatalog = () => {
    let shown = 0;
    for (const item of products) {
      const terms = `${item.title} ${item.tags.join(" ")}`.toLowerCase();
      const visible = (!activeFilter || item.tags.includes(activeFilter)) &&
        (!searchText || terms.includes(searchText));
      item.card.hidden = !visible;
      if (visible) shown++;
    }
    const suffix = `${shown} wallpaper${shown === 1 ? "" : "s"}`;
    status.textContent = `${shown ? "Showing" : "No matching"} ${shown ? suffix : "wallpapers"}${activeFilter ? ` in ${activeFilter}` : ""}${searchText ? ` for “${searchText}”` : ""}`;
    reset.hidden = !activeFilter && !searchText;
  };
  cards.forEach(card => {
    const product = products.find(item => item.id === card.dataset.id);
    if (!product) return;
    const add = card.querySelector(".add-cart");
    const buy = card.querySelector(".buy-now");
    const addOne = () => {
      if ((cart[product.id] || 0) >= 99) { notice("The maximum is 99 rolls per wallpaper."); return false; }
      update(product.id, 1);
      return true;
    };
    add.addEventListener("click", () => { if (addOne()) notice(`${product.title} added to cart.`); });
    buy.addEventListener("click", () => { addOne(); displayDialog(cartDialog); });
  });
  document.querySelector(".cart").addEventListener("click", () => displayDialog(cartDialog));
  checkoutStart.addEventListener("click", () => {
    checkoutForm.hidden = false;
    checkoutStatus.textContent = "";
    document.querySelector("#checkout-name").focus();
  });
  checkoutForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (checkoutPending) return;
    const items = Object.entries(cart).map(([id, quantity]) => ({ id, quantity }));
    if (!items.length) {
      checkoutStatus.textContent = "Your cart is empty. Add an item before placing an order.";
      return;
    }
    if (location.protocol === "file:") {
      checkoutStatus.textContent = "Checkout needs the local server. Start it using the instructions in the README, then open the site through localhost.";
      return;
    }
    const fields = new FormData(checkoutForm);
    const customer = {
      name: String(fields.get("name") || "").trim(),
      email: String(fields.get("email") || "").trim(),
      address: String(fields.get("address") || "").trim()
    };
    if (!customer.name || !customer.email || !customer.address) {
      checkoutStatus.textContent = "Please complete all contact and delivery details.";
      return;
    }
    checkoutPending = true;
    checkoutSubmit.disabled = true;
    renderCart();
    checkoutStatus.textContent = "Submitting your order request…";
    try {
      const payment = String(fields.get("payment") || "request");
      const endpoint = payment === "request" ? "api.php?route=orders" : `payments.php?action=${payment === "paypal" ? "paypal-create" : "authorize-create"}`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, customer })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "We could not submit your order. Please try again.");
      if (payment === "paypal") {
        const url = new URL(result.approveUrl);
        if (url.protocol !== "https:" || !["www.sandbox.paypal.com", "sandbox.paypal.com"].includes(url.hostname)) throw new Error("Unexpected PayPal sandbox address.");
        location.assign(url.href);
        return;
      }
      if (payment === "authorize") {
        const url = new URL(result.formUrl);
        if (url.protocol !== "https:" || url.hostname !== "test.authorize.net" || !result.token) throw new Error("Unexpected Authorize.Net sandbox address.");
        const paymentForm = document.createElement("form");
        paymentForm.method = "post"; paymentForm.action = url.href;
        const token = document.createElement("input");
        token.type = "hidden"; token.name = "token"; token.value = result.token;
        paymentForm.append(token); document.body.append(paymentForm); paymentForm.submit();
        return;
      }
      // The cart is locked while the order is being submitted.
      for (const item of items) {
        const remaining = (cart[item.id] || 0) - item.quantity;
        if (remaining > 0) cart[item.id] = remaining;
        else delete cart[item.id];
      }
      save();
      renderCart();
      checkoutForm.reset();
      checkoutForm.hidden = true;
      checkoutStatus.textContent = `Your order request has been received${result.id ? ` (reference ${result.id})` : ""}. Your order request has been saved. No payment was processed.`;
    } catch (error) {
      checkoutStatus.textContent = error.message || "Could not reach the server. Your cart has been kept; please try again.";
    } finally {
      checkoutPending = false;
      checkoutSubmit.disabled = false;
      renderCart();
    }
  });
  document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => closeDialog(document.getElementById(button.dataset.close))));
  [cartDialog, infoDialog].forEach(dialog => dialog.addEventListener("click", event => {
    if (event.target === dialog) closeDialog(dialog);
  }));
  document.querySelectorAll("[data-filter]").forEach(link => {
    link.addEventListener("click", () => {
      activeFilter = link.dataset.filter;
      searchText = "";
      search.value = "";
      renderCatalog();
    });
  });
  document.querySelector("#search-form").addEventListener("submit", event => {
    event.preventDefault();
    searchText = search.value.trim().toLowerCase();
    activeFilter = "";
    renderCatalog();
    document.querySelector("#featured").scrollIntoView({behavior:"smooth"});
  });
  search.addEventListener("input", () => {
    searchText = search.value.trim().toLowerCase();
    activeFilter = "";
    renderCatalog();
  });
  reset.addEventListener("click", () => {
    search.value = ""; searchText = ""; activeFilter = "";
    renderCatalog();
  });
  const zoomDialog = document.createElement("dialog");
  zoomDialog.className = "store-dialog zoom-dialog";
  zoomDialog.setAttribute("aria-labelledby", "zoom-title");
  zoomDialog.innerHTML = '<div class="dialog-header"><h2 id="zoom-title">Wallpaper image</h2><button class="dialog-close" type="button" aria-label="Close image">&times;</button></div><div class="zoom-photo photo"><span class="atlas"></span></div><p>Enlarged view</p>';
  document.body.append(zoomDialog);
  zoomDialog.querySelector(".dialog-close").addEventListener("click", () => closeDialog(zoomDialog));
  zoomDialog.addEventListener("click", event => { if (event.target === zoomDialog) closeDialog(zoomDialog); });
  document.querySelectorAll(".product-image-zoom").forEach(button => button.addEventListener("click", () => {
    zoomDialog.querySelector("#zoom-title").textContent = button.closest(".product-card").dataset.name;
    const tile = Number(button.dataset.zoom);
    zoomDialog.querySelector(".zoom-photo .atlas").className = `atlas tile-${Math.max(1, Math.min(12, tile))}`;
    displayDialog(zoomDialog);
  }));
  renderCart();
  renderCatalog();
})();

