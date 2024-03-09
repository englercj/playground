import { QueryInterface, DataTypes } from 'sequelize';
import { MigrationParams } from 'umzug';

export async function up({ context: queryInterface }: MigrationParams<QueryInterface>)
{
    await queryInterface.createTable('external_js', {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
        },
        url: {
            type: DataTypes.STRING(1023),
            allowNull: false,
        },
        playgroundId: {
            type: DataTypes.INTEGER,
            references: {
                model: 'playgrounds',
                key: 'id',
            },
            onDelete: 'cascade',
            onUpdate: 'cascade',
        },
        createdAt: {
            type: DataTypes.DATE,
        },
        updatedAt: {
            type: DataTypes.DATE,
        },
        lockVersion: {
            type: DataTypes.INTEGER,
        },
    });
}

export async function down({ context: queryInterface }: MigrationParams<QueryInterface>)
{
    await queryInterface.dropTable('external_js');
}
