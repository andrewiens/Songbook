<?php

declare(strict_types=1);
// SPDX-License-Identifier: AGPL-3.0-or-later
namespace OCA\Songbook\Migration;

use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

final class Version000506Date20270101010000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable('songbook_setlists');
		foreach (['live_item_id', 'live_version', 'live_until'] as $name) {
			if (!$table->hasColumn($name)) {
				$table->addColumn($name, Types::BIGINT, ['notnull' => true, 'default' => 0]);
			}
		}
		return $schema;
	}
}
