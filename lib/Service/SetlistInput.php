<?php

declare(strict_types=1);
// SPDX-License-Identifier: AGPL-3.0-or-later
namespace OCA\Songbook\Service;

use OCA\Songbook\Exception\ApiException;

final class SetlistInput {
	public const MAX_ITEMS = 200;

	public function name(mixed $value): string {
		if (!is_string($value) || !mb_check_encoding($value, 'UTF-8') || trim($value) === '' || mb_strlen(trim($value)) > 100 || preg_match('/[\x00-\x1f\x7f]/', $value)) {
			throw new ApiException('Der Setlistenname muss 1 bis 100 Zeichen enthalten.', 400);
		}
		return trim($value);
	}

	public function id(mixed $value): int {
		if ((!is_int($value) && !is_string($value)) || filter_var($value, FILTER_VALIDATE_INT) === false || (int)$value < 1 || (int)$value >= 9007199254740991) {
			throw new ApiException('Ungültige ID oder Revision.', 400);
		}
		return (int)$value;
	}

	public function positionId(mixed $value): int {
		return $value === 0 || $value === '0' ? 0 : $this->id($value);
	}

	public function performancePosition(array $row): array {
		return ['position' => [
			'version' => (int)$row['live_version'],
			'itemId' => (int)$row['live_until'] > time() && (int)$row['live_item_id'] > 0 ? (int)$row['live_item_id'] : null,
		]];
	}

	private function encodeTransposition(mixed $value): ?string {
		if ($value === null) { return null; }
		if (!is_array($value) || array_diff(array_keys($value), ['semitones', 'accidentals', 'notation'])
			|| !is_int($value['semitones'] ?? null) || abs($value['semitones']) > 11
			|| !in_array($value['accidentals'] ?? null, ['auto', 'sharp', 'flat'], true)
			|| !in_array($value['notation'] ?? null, ['international', 'german'], true)) {
			throw new ApiException('Ungültige Transposition.', 400);
		}
		return json_encode($value, JSON_THROW_ON_ERROR);
	}

	public function describeItem(array $item, ?array $song): array {
		$result = ['id' => (int)$item['id'], 'songId' => (int)$item['song_id'], 'position' => (int)$item['position'], 'notes' => $item['notes'], 'song' => $song];
		if (isset($item['transposition'])) {
			$result['transposition'] = json_decode($item['transposition'], true, flags: JSON_THROW_ON_ERROR);
		}
		return $result;
	}

	/** Existing occurrence IDs are stable; only genuinely new references need lookup. */
	public function items(mixed $items, array $existing, callable $validateNewSong): array {
		if (!is_array($items) || !array_is_list($items)) {
			throw new ApiException('Eine geordnete Liste von Einträgen ist erforderlich.', 400);
		}
		if (count($items) > self::MAX_ITEMS) {
			throw new ApiException('Eine Setliste darf höchstens 200 Einträge enthalten.', 413);
		}
		$known = array_column($existing, null, 'id');
		$seen = [];
		$validated = [];
		$result = [];
		foreach ($items as $item) {
			if (!is_array($item) || array_diff(array_keys($item), ['id', 'songId', 'notes', 'transposition'])) {
				throw new ApiException('Ungültiger Setlisteneintrag.', 400);
			}
			$songId = $this->id($item['songId'] ?? null);
			$id = isset($item['id']) ? $this->id($item['id']) : null;
			$notes = $item['notes'] ?? '';
			if (!is_string($notes) || !mb_check_encoding($notes, 'UTF-8') || mb_strlen($notes) > 1000 || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', $notes)) {
				throw new ApiException('Notizen dürfen höchstens 1000 Zeichen enthalten.', 400);
			}
			if ($id !== null) {
				if (isset($seen[$id]) || !isset($known[$id]) || (int)$known[$id]['song_id'] !== $songId) {
					throw new ApiException('Eintrag gehört nicht zu dieser Setliste oder ist doppelt angegeben.', 400);
				}
				$seen[$id] = true;
			} elseif (!isset($validated[$songId])) {
				$validateNewSong($songId);
				$validated[$songId] = true;
			}
			$transposition = $id === null ? null : ($known[$id]['transposition'] ?? null);
			if (array_key_exists('transposition', $item)) {
				$transposition = $this->encodeTransposition($item['transposition']);
			}
			$entry = ['id' => $id, 'song_id' => $songId, 'notes' => $notes];
			if ($transposition !== null) { $entry['transposition'] = $transposition; }
			$result[] = $entry;
		}
		return $result;
	}
}
