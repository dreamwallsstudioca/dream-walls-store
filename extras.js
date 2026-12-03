(() => {
  "use strict";

  const post = async (url, data) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    let result = {};
    try { result = await response.json(); } catch (_) { /* handle non-JSON error below */ }
    if (!response.ok) throw new Error(result.error || "We couldn't submit your request. Please try again.");
    return result;
  };

  const newsletter = document.querySelector("#newsletter-form");
  newsletter.addEventListener("submit", async event => {
    event.preventDefault();
    if (!newsletter.reportValidity()) return;
    const input = document.querySelector("#newsletter-email");
    const status = document.querySelector("#newsletter-status");
    const submit = newsletter.querySelector("button[type=submit]");
    submit.disabled = true;
    status.textContent = "Submitting…";
    try {
      await post("api.php?route=subscriptions", { email: input.value.trim() });
      status.textContent = "Thanks! Your email has been added to the subscription list.";
      newsletter.reset();
    } catch (error) {
      status.textContent = error instanceof TypeError ? "Unable to connect. Please start the website server and try again." : error.message;
    } finally {
      submit.disabled = false;
    }
  });

  const dialog = document.createElement("dialog");
  dialog.className = "store-dialog sample-dialog";
  dialog.setAttribute("aria-labelledby", "sample-title");
  dialog.innerHTML = `
    <div class="dialog-header"><h2 id="sample-title">Request a Sample</h2><button class="dialog-close" type="button" aria-label="Close sample request">×</button></div>
    <p>Choose a wallpaper and enter your details to submit a sample request.</p>
    <form id="sample-form">
      <label for="sample-product">Wallpaper</label>
      <select id="sample-product" required></select>
      <label for="sample-name">Full name</label>
      <input id="sample-name" name="name" autocomplete="name" required maxlength="120">
      <label for="sample-email">Email address</label>
      <input id="sample-email" name="email" type="email" autocomplete="email" required maxlength="254">
      <label for="sample-address">Mailing address</label>
      <textarea id="sample-address" name="address" autocomplete="street-address" required maxlength="500" rows="3"></textarea>
      <p id="sample-status" role="status" aria-live="polite"></p>
      <button class="button button-gold" type="submit">Send Sample Request</button>
    </form>`;
  document.body.append(dialog);
  const select = dialog.querySelector("#sample-product");
  document.querySelectorAll("#product-grid .product-card").forEach(card => {
    const option = document.createElement("option");
    option.value = card.dataset.id;
    option.textContent = card.dataset.name;
    select.append(option);
  });
  const close = () => typeof dialog.close === "function" ? dialog.close() : dialog.removeAttribute("open");
  dialog.querySelector(".dialog-close").addEventListener("click", close);
  dialog.addEventListener("click", event => { if (event.target === dialog) close(); });
  document.querySelector(".hero-actions .button-outline").addEventListener("click", () => {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  });
  const sampleForm = dialog.querySelector("#sample-form");
  sampleForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!sampleForm.reportValidity()) return;
    const status = dialog.querySelector("#sample-status");
    const submit = sampleForm.querySelector("button[type=submit]");
    submit.disabled = true;
    status.textContent = "Submitting…";
    try {
      await post("api.php?route=samples", {
        productId: select.value,
        name: dialog.querySelector("#sample-name").value.trim(),
        email: dialog.querySelector("#sample-email").value.trim(),
        address: dialog.querySelector("#sample-address").value.trim()
      });
      sampleForm.reset();
      status.textContent = "Your sample request has been saved.";
    } catch (error) {
      status.textContent = error instanceof TypeError ? "Unable to connect. Please start the website server and try again." : error.message;
    } finally {
      submit.disabled = false;
    }
  });

  const descriptions = {
    "Shipping & Returns": "For shipping rates, delivery times, or a return, contact us at dreamwallsca@gmail.com or (619) 771-0771. We can help with your specific order.",
    "FAQ": "Need help choosing wallpaper, calculating rolls, or arranging installation? Contact us at dreamwallsca@gmail.com or (619) 771-0771.",
    "Product Care": "Care varies by wallpaper material. Check the manufacturer's instructions before cleaning, and test any cleaning method in an inconspicuous area first.",
    "Blog": "Looking for wallpaper inspiration? Explore our collections above or contact us for design advice at dreamwallsca@gmail.com.",
    "Trade Program": "Designers and trade professionals can contact dreamwallsca@gmail.com to discuss project needs.",
    "Privacy Policy": "This site stores information submitted through its order, sample request, and subscription forms. Contact dreamwallsca@gmail.com with questions about your information.",
    "Terms of Service": "Product availability, shipping, and installation details should be confirmed with Dream Walls Studio. Contact dreamwallsca@gmail.com with questions.",
    "Instagram": "Contact us at dreamwallsca@gmail.com to ask about our social media channels.",
    "Facebook": "Contact us at dreamwallsca@gmail.com to ask about our social media channels.",
    "Pinterest": "Contact us at dreamwallsca@gmail.com to ask about our social media channels.",
    "YouTube": "Contact us at dreamwallsca@gmail.com to ask about our social media channels."
  };
  document.querySelectorAll(".site-footer button").forEach(button => {
    button.addEventListener("click", () => {
      const title = button.textContent.trim() || button.getAttribute("aria-label");
      const info = document.querySelector("#info-dialog");
      document.querySelector("#info-title").textContent = title;
      document.querySelector("#info-description").textContent = descriptions[title] || "Contact us at dreamwallsca@gmail.com for more information.";
      if (typeof info.showModal === "function") info.showModal();
      else info.setAttribute("open", "");
    });
  });
})();

