const form = document.querySelector("form");
const message = document.querySelector("#message");
const toggle = document.querySelector("[data-toggle]");

/* Password visibility */

toggle?.addEventListener("click", () => {
  const input = document.querySelector("#password");
  const visible = input.type === "password";

  input.type = visible ? "text" : "password";
  toggle.textContent = visible ? "Hide" : "Show";
});

/* Display messages */

const show = (text, type = "error") => {
  message.textContent = text;
  message.className = `student-message show ${type}`;
};

/* Student login */

if (location.pathname.endsWith("/login.html")) {
  const code = new URLSearchParams(location.search).get("institute");

  if (code) {
    form.instituteCode.value = code;
  }

  form.onsubmit = async (event) => {
    event.preventDefault();

    const button = event.submitter;

    button.disabled = true;
    button.textContent = "Signing in...";

    try {
      const response = await fetch("/api/student-auth/login", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      location.href = result.data.redirect;
    } catch (error) {
      show(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Sign in";
    }
  };
}

/* Student password setup */

const isSetupPage = ["/s", "/s/", "/student/setup", "/student/setup.html"].includes(location.pathname);

if (isSetupPage) {
  // Support new and old setup links

  const token = location.hash.slice(1) || new URLSearchParams(location.search).get("token");

  form.onsubmit = async (event) => {
    event.preventDefault();

    if (!token) {
      return show("Invalid setup link. Contact your institute.");
    }

    const password = form.password.value;

    const confirmPassword = document.querySelector("#confirm").value;

    if (password !== confirmPassword) {
      return show("Passwords do not match.");
    }

    const button = event.submitter;

    button.disabled = true;
    button.textContent = "Creating...";

    try {
      const response = await fetch("/api/student-auth/setup/complete", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          token,
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Password setup failed.");
      }

      show(result.message, "success");

      setTimeout(() => {
        location.replace(result.data.redirect);
      }, 600);
    } catch (error) {
      show(error.message);

      button.disabled = false;
      button.textContent = "Create password";
    }
  };
}
