import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:3000/api"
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
