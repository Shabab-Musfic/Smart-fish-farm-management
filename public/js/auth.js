document.addEventListener('DOMContentLoaded', () => {
    const alertBox = document.getElementById('auth-alert');
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');

    function showMessage(msg, isSuccess = false) {
        alertBox.textContent = msg;
        alertBox.className = `alert ${isSuccess ? 'alert-success' : 'alert-danger'}`;
        alertBox.classList.remove('hidden');
    }

    function clearMessage() {
        alertBox.classList.add('hidden');
    }

    tabLogin.addEventListener('click', () => {
        clearMessage();
        tabLogin.classList.add('active');
        tabRegister.classList.remove('active');
        loginForm.classList.remove('hidden');
        registerForm.classList.add('hidden');
    });

    tabRegister.addEventListener('click', () => {
        clearMessage();
        tabRegister.classList.add('active');
        tabLogin.classList.remove('active');
        registerForm.classList.remove('hidden');
        loginForm.classList.add('hidden');
    });

    document.getElementById('btn-toggle-login-pass').addEventListener('click', function () {
        const input = document.getElementById('login-password');
        input.type = input.type === 'password' ? 'text' : 'password';
        this.textContent = input.type === 'password' ? 'Show' : 'Hide';
    });

    document.getElementById('btn-toggle-reg-pass').addEventListener('click', function () {
        const input = document.getElementById('reg-password');
        input.type = input.type === 'password' ? 'text' : 'password';
        this.textContent = input.type === 'password' ? 'Show' : 'Hide';
    });

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearMessage();

        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;

        if (!username || !password) {
            return showMessage('Please enter both username and password.');
        }

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await res.json();

            if (!res.ok) {
                return showMessage(data.error || 'Invalid username or password.');
            }

            showMessage('Login successful! Opening dashboard...', true);
            window.location.href = '/dashboard.html';
        } catch (err) {
            showMessage('Cannot reach server. Make sure npm start is running in VS Code.');
        }
    });

    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearMessage();

        const full_name = document.getElementById('reg-fullname').value.trim();
        const username = document.getElementById('reg-username').value.trim();
        const role = document.getElementById('reg-role').value;
        const password = document.getElementById('reg-password').value;

        if (!full_name || !username || !password) {
            return showMessage('Please fill in Full Name, Username, and Password.');
        }

        try {
            const res = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ full_name, username, role, password })
            });
            const data = await res.json();

            if (!res.ok) {
                return showMessage(data.error || 'Could not create account.');
            }

            showMessage(data.message || 'Account created! Redirecting...', true);
            window.location.href = '/dashboard.html';
        } catch (err) {
            showMessage('Cannot reach server. Restart npm start in VS Code.');
        }
    });
});