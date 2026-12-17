import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ShortcutLetters } from "@workspace/shared/shortcuts";

import { queryKeys } from "../api/query-keys.ts";
import { useApiClient } from "../app/app-providers.tsx";

const NO_LETTERS_CHOSEN: ShortcutLetters = {};

/** The letters the signed-in person chose for their shortcuts ({} until loaded, or when none are chosen). */
export function useShortcutLetters() {
  const apiClient = useApiClient();
  const shortcutLettersQuery = useQuery({
    queryKey: queryKeys.shortcutLetters,
    queryFn: async () => {
      const response = await apiClient.shortcuts.get();
      return response.letters;
    },
  });
  return shortcutLettersQuery.data ?? NO_LETTERS_CHOSEN;
}

/** Saves all of them. The new letters show at once, and go back if the save fails. */
export function useSaveShortcutLetters() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (letters: ShortcutLetters) => {
      const response = await apiClient.shortcuts.save(letters);
      return response.letters;
    },
    onMutate: async (letters) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.shortcutLetters });
      const previousLetters = queryClient.getQueryData<ShortcutLetters>(queryKeys.shortcutLetters);
      queryClient.setQueryData(queryKeys.shortcutLetters, letters);
      return { previousLetters };
    },
    onError: (_error, _letters, context) => {
      queryClient.setQueryData(queryKeys.shortcutLetters, context?.previousLetters);
    },
    onSuccess: (savedLetters) => {
      queryClient.setQueryData(queryKeys.shortcutLetters, savedLetters);
    },
  });
}
