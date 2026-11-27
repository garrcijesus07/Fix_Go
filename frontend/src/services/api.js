import axios from "axios";

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

if (!import.meta.env.DEV && !configuredApiUrl) {
    throw new Error("VITE_API_URL debe apuntar a la API HTTPS antes de compilar para producción.");
}

const apiBaseUrl = configuredApiUrl
    ? `${configuredApiUrl.replace(/\/+$/, "")}${/\/api$/i.test(configuredApiUrl) ? "" : "/api"}`
    : "http://localhost:3000/api";

const api = axios.create({
    baseURL: apiBaseUrl
});

api.interceptors.request.use((config) => {
    const token = localStorage.getItem("token");

    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
});

api.interceptors.response.use(
    (response) => {
        window.dispatchEvent(new Event("fixgo:connection-restored"));
        return response;
    },
    (error) => {
        if (!error.response) {
            window.dispatchEvent(new Event("fixgo:connection-lost"));
        }

        if (error.response?.status === 401) {
            localStorage.removeItem("token");
            localStorage.removeItem("rol");
            window.dispatchEvent(new Event("auth:logout"));
        }

        return Promise.reject(error);
    }
);

export default api;
