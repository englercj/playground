import { QueryInterface, DataTypes } from 'sequelize';
import { MigrationParams } from 'umzug';

export async function up({ context: queryInterface }: MigrationParams<QueryInterface>)
{
    await queryInterface.addColumn('playgrounds', 'autoUpdate', {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
    });
}

export async function down({ context: queryInterface }: MigrationParams<QueryInterface>)
{
    await queryInterface.removeColumn('playgrounds', 'autoUpdate');
}
