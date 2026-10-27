import { useLanguage } from '../context/LanguageContext';

export default function PageAVenir({ message = 'Cette page sera construite prochainement.' }) {
  const { t } = useLanguage();
  return message ? <div className="panel">{t(message)}</div> : null;
}