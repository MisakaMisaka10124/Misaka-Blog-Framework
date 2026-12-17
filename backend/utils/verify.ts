import { getConfig } from '../services/config';
import svgCaptcha from 'svg-captcha';

const captchaStore = new Map<string, {text: string, expires: number}>();

export const generateCaptcha = () => {
    const config = getConfig();
    const captcha = svgCaptcha.create({
        size: config.captcha.size,
        noise: config.captcha.noise,
        color: config.captcha.color,
        background: config.captcha.background
    });
    const id = crypto.randomUUID();
    if (captchaStore.size >= 5000) captchaStore.delete(captchaStore.keys().next().value!);
    const expires = Date.now() + config.captcha.expires_in_ms;

    captchaStore.set(id, { text: captcha.text.toLowerCase(), expires });

    return { id, data: captcha.data };
};

export const verifyCaptcha = (id: string, text: string): boolean => {
    const record = captchaStore.get(id);
    if (!record) return false;
    
    captchaStore.delete(id);
    
    if (Date.now() > record.expires) return false;
    
    return typeof text === "string" && record.text === text.toLowerCase();
};