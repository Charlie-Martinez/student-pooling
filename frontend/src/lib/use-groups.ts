import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { type Group } from './api';
import { apiRequest } from './api-request';

/**
 * Loads the groups you're in, and loads them again every time the screen
 * using this comes back into view. That way leaving, deleting or making a
 * group on another screen shows up as soon as you come back.
 *
 * @returns
 * - `groups`: newest first
 * - `loading`: `true` until the first load finishes
 * - `error`: a message to show people, or `''`
 * - `reload`: loads again, like for pull to refresh
 */
export function useGroups() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      setGroups(await apiRequest<Group[]>('/groups'));
      setError('');
    } catch (err) {
      console.log('Failed to load groups:', err);
      setError("Couldn't load your groups.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  return { groups, loading, error, reload };
}
