import { QueryInterface, DataTypes } from 'sequelize';
import { MigrationParams } from 'umzug';

export async function up({ context: queryInterface }: MigrationParams<QueryInterface>)
{
    await queryInterface.createTable('playgrounds', {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
        },
        slug: {
            type: DataTypes.CHAR(31),
            allowNull: false,
        },
        name: {
            type: DataTypes.STRING(127),
        },
        description: {
            type: DataTypes.STRING(511),
        },
        contents: {
            type: DataTypes.TEXT({ length: 'medium' }),
            allowNull: false,
        },
        author: {
            type: DataTypes.STRING(127),
        },
        versionsCount: {
            type: DataTypes.INTEGER,
            defaultValue: 1,
        },
        starCount: {
            type: DataTypes.INTEGER,
            defaultValue: 0,
        },
        pixiVersion: {
            type: DataTypes.STRING(1023),
            allowNull: false,
        },
        isPublic: {
            type: DataTypes.BOOLEAN,
            defaultValue: true,
        },
        isFeatured: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
        },
        isOfficial: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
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

    await queryInterface.addIndex('playgrounds', {
        name: 'playgrounds_unique_slug',
        type: 'UNIQUE',
        fields: ['slug'],
    });

    await queryInterface.addIndex('playgrounds', {
        name: 'playgrounds_is_public',
        fields: ['isPublic'],
        where: {
            isPublic: true,
        },
    });

    await queryInterface.addIndex('playgrounds', {
        name: 'playgrounds_is_featured',
        fields: ['isFeatured'],
        where: {
            isFeatured: true,
        },
    });

    await queryInterface.addIndex('playgrounds', {
        name: 'playgrounds_is_official',
        fields: ['isOfficial'],
        where: {
            isOfficial: true,
        },
    });

    await queryInterface.addIndex('playgrounds', {
        name: 'fulltext_name_description_author',
        type: 'FULLTEXT',
        fields: ['name', 'description', 'author'],
    });

    await queryInterface.createTable('tags', {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
        },
        name: {
            type: DataTypes.STRING(255),
            allowNull: false,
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

    await queryInterface.createTable('playground_tags', {
        playgroundId: {
            type: DataTypes.INTEGER,
            references: {
                model: 'playgrounds',
                key: 'id',
            },
            onDelete: 'cascade',
            onUpdate: 'cascade',
        },
        tagId: {
            type: DataTypes.INTEGER,
            references: {
                model: 'tags',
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
    await queryInterface.dropTable('playground_tags');
    await queryInterface.dropTable('tags');
    await queryInterface.dropTable('playgrounds');
}
