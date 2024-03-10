import { Table, Column, Model, ForeignKey, BelongsTo, DataType } from 'sequelize-typescript';
import { Playground } from './Playground';

@Table({
    tableName: 'external_js',
    modelName: 'external_js',
    timestamps: true,
})
export class ExternalJs extends Model<ExternalJs>
{
    /**
     * The user-defined name of the tag.
     *
     */
    @Column({
        type: DataType.STRING(1023),
        allowNull: false,
    })
    declare url: string;

    /**
     * The playground this external js object belongs to.
     *
     */
    @ForeignKey(() => Playground)
    @Column({
        type: DataType.INTEGER,
    })
    declare playgroundId: number;

    @BelongsTo(() => Playground)
    declare playground: Playground;
}
