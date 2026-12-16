import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'movie_follows'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE')
      table.integer('movie_id').unsigned().notNullable().references('id').inTable('movies').onDelete('CASCADE')
      table.timestamp('notified_at').nullable()

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.unique(['user_id', 'movie_id'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}