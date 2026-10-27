import { useEffect } from 'react';

export const PAGE_SEARCH_EVENT = 'eni:page-search';

export default function usePageSearch(onSearch) {
  useEffect(() => {
    const recevoirRecherche = (event) => {
      onSearch(event.detail?.query || '');
    };
    window.addEventListener(PAGE_SEARCH_EVENT, recevoirRecherche);
    return () => window.removeEventListener(PAGE_SEARCH_EVENT, recevoirRecherche);
  }, [onSearch]);
}
