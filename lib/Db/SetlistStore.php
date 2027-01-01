<?php

declare(strict_types=1);
// SPDX-License-Identifier: AGPL-3.0-or-later
namespace OCA\Songbook\Db;

use OCA\Songbook\Exception\ApiException;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

class SetlistStore {
	public function __construct(private readonly IDBConnection $db) {
	}

	private function rows(string $table, string $column, int $value, string $order = 'id'): array {
		$q = $this->db->getQueryBuilder();
		$q->select('*')->from($table)->where($q->expr()->eq($column, $q->createNamedParameter($value, IQueryBuilder::PARAM_INT)))->orderBy($order)->setMaxResults(1001);
		$result = $q->executeQuery();
		try { return $result->fetchAllAssociative(); } finally { $result->closeCursor(); }
	}

	private function transaction(callable $operation): mixed {
		$this->db->beginTransaction();
		try {
			$result = $operation();
			$this->db->commit();
			return $result;
		} catch (\Throwable $error) {
			$this->db->rollBack();
			throw $error;
		}
	}

	public function listing(int $libraryId): array {
		return $this->rows('songbook_setlists', 'library_id', $libraryId);
	}

	public function snapshot(int $id, ?int $afterRevision = null): array {
		// One statement observes parent revision and ordered items from the same
		// committed state, without platform-specific SELECT FOR UPDATE support.
		$q = $this->db->getQueryBuilder();
		// During polling keep the parent for authorization, but skip all unchanged items.
		$join = $q->expr()->eq('s.id', 'i.setlist_id');
		if ($afterRevision !== null) {
			$join = $q->expr()->andX($join, $q->expr()->neq('s.revision', $q->createNamedParameter($afterRevision, IQueryBuilder::PARAM_INT)));
		}
		$q->select('s.*')->selectAlias('i.id', 'item_id')->addSelect('i.song_id', 'i.position', 'i.notes', 'i.transposition')
			->from('songbook_setlists', 's')
			->leftJoin('s', 'songbook_setlist_items', 'i', $join)
			->where($q->expr()->eq('s.id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->orderBy('i.position');
		$result = $q->executeQuery();
		try { $rows = $result->fetchAllAssociative(); } finally { $result->closeCursor(); }
		$row = $rows[0] ?? throw new ApiException('Setliste nicht verfügbar.', 404);
		$items = [];
		foreach ($rows as $joined) {
			if ($joined['item_id'] !== null) {
				$items[] = ['id' => $joined['item_id'], 'song_id' => $joined['song_id'], 'position' => $joined['position'], 'notes' => $joined['notes'],
					'transposition' => $joined['transposition']];
			}
		}
		unset($row['item_id'], $row['song_id'], $row['position'], $row['notes'], $row['transposition']);
		return ['row' => $row, 'items' => $items];
	}

	/** A performance has its own counter. Turning a page must never invalidate a setlist draft. */
	public function setPosition(array $snapshot, int $itemId, ?int $version): array {
		$row = $snapshot['row'];
		$current = (int)$row['live_version'];
		// Only an explicit start may take over. Late changes or releases from an old leader lose.
		if ($version !== null && $version !== $current) {
			throw new ApiException('Ein anderes Gerät hat die Leitung übernommen.', 409);
		}
		if ($itemId === 0 && $version === null) {
			throw new ApiException('Zum Beenden ist die aktuelle Version erforderlich.', 400);
		}
		if ($itemId !== 0 && !in_array($itemId, array_map('intval', array_column($snapshot['items'], 'id')), true)) {
			throw new ApiException('Die Position ist in dieser Setliste nicht verfügbar.', 400);
		}
		$q = $this->db->getQueryBuilder();
		$q->update('songbook_setlists')
			->set('live_item_id', $q->createNamedParameter($itemId, IQueryBuilder::PARAM_INT))
			->set('live_until', $q->createNamedParameter($itemId === 0 ? 0 : time() + 90, IQueryBuilder::PARAM_INT))
			->set('live_version', $q->createNamedParameter($current + 1, IQueryBuilder::PARAM_INT))
			->where($q->expr()->eq('id', $q->createNamedParameter((int)$row['id'], IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->eq('revision', $q->createNamedParameter((int)$row['revision'], IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->eq('live_version', $q->createNamedParameter($current, IQueryBuilder::PARAM_INT)));
		if ($q->executeStatement() !== 1) {
			throw new ApiException('Die Setliste oder die Leitung hat sich geändert.', 409);
		}
		return ['version' => $current + 1];
	}

	private function insert(string $table, array $values): int {
		$q = $this->db->getQueryBuilder();
		$q->insert($table);
		foreach ($values as $column => $value) {
			$q->setValue($column, $q->createNamedParameter($value, is_int($value) ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_STR));
		}
		$q->executeStatement();
		return $values['id'] ?? $this->db->lastInsertId($table);
	}

	public function create(int $libraryId, string $name, string $uid): int {
		return $this->insert('songbook_setlists', ['library_id' => $libraryId, 'name' => $name, 'revision' => 1, 'created_by' => $uid, 'created_at' => time(), 'updated_at' => time()]);
	}

	private function deleteRows(string $table, string $column, int $id): void {
		$q = $this->db->getQueryBuilder();
		$q->delete($table)->where($q->expr()->eq($column, $q->createNamedParameter($id, IQueryBuilder::PARAM_INT)))->executeStatement();
	}

	/** First write is a compare-and-swap; it serializes updates even on SQLite. */
	public function replace(int $id, int $revision, ?string $name, ?array $items, bool $delete = false): void {
		$this->transaction(function () use ($id, $revision, $name, $items, $delete): void {
			$q = $this->db->getQueryBuilder();
			$q->update('songbook_setlists')->set('revision', $q->createNamedParameter($revision + 1, IQueryBuilder::PARAM_INT))
				->set('updated_at', $q->createNamedParameter(time(), IQueryBuilder::PARAM_INT))
				->where($q->expr()->eq('id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
				->andWhere($q->expr()->eq('revision', $q->createNamedParameter($revision, IQueryBuilder::PARAM_INT)));
			if ($name !== null) { $q->set('name', $q->createNamedParameter($name)); }
			if ($q->executeStatement() !== 1) {
				throw new ApiException('Die Setliste wurde inzwischen geändert oder gelöscht. Bitte neu laden.', 409);
			}
			if ($items !== null || $delete) { $this->deleteRows('songbook_setlist_items', 'setlist_id', $id); }
			if ($delete) {
				$this->deleteRows('songbook_setlist_shares', 'setlist_id', $id);
				$this->deleteRows('songbook_setlists', 'id', $id);
			} elseif ($items !== null) {
				// Stop pointing at a removed occurrence without affecting a concurrent reorder.
				$kept = array_values(array_filter(array_column($items, 'id')));
				$clear = $this->db->getQueryBuilder();
				$clear->update('songbook_setlists')->set('live_item_id', $clear->createNamedParameter(0, IQueryBuilder::PARAM_INT))
					->where($clear->expr()->eq('id', $clear->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
					->andWhere($clear->expr()->gt('live_item_id', $clear->createNamedParameter(0, IQueryBuilder::PARAM_INT)));
				if ($kept) {
					$clear->andWhere($clear->expr()->notIn('live_item_id', $clear->createNamedParameter($kept, IQueryBuilder::PARAM_INT_ARRAY)));
				}
				$clear->executeStatement();
				foreach ($items as $position => $item) {
					$values = ['setlist_id' => $id, 'song_id' => $item['song_id'], 'position' => $position, 'notes' => $item['notes']];
					if ($item['id'] !== null) { $values['id'] = $item['id']; }
					if (isset($item['transposition'])) { $values['transposition'] = $item['transposition']; }
					$this->insert('songbook_setlist_items', $values);
				}
			}
		});
	}
}
