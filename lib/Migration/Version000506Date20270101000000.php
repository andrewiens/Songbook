<?php

declare(strict_types=1);
// SPDX-License-Identifier: AGPL-3.0-or-later
namespace OCA\Songbook\Migration;

use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

final class Version000506Date20270101000000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable('songbook_songs');
		if (!$table->hasColumn('capo')) {
			// NULL marks older cached metadata. Reindex lazily on the next authorized read.
			$table->addColumn('capo', Types::SMALLINT, ['notnull' => false]);
		}
		return $schema;
	}
}
