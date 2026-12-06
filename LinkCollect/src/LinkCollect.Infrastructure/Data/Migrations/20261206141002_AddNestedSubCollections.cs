using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LinkCollect.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddNestedSubCollections : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ParentCollectionId",
                table: "Collections",
                type: "int",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Collections_ParentCollectionId",
                table: "Collections",
                column: "ParentCollectionId");

            migrationBuilder.CreateIndex(
                name: "IX_Collections_UserId_ParentCollectionId",
                table: "Collections",
                columns: new[] { "UserId", "ParentCollectionId" });

            migrationBuilder.AddForeignKey(
                name: "FK_Collections_Collections_ParentCollectionId",
                table: "Collections",
                column: "ParentCollectionId",
                principalTable: "Collections",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Collections_Collections_ParentCollectionId",
                table: "Collections");

            migrationBuilder.DropIndex(
                name: "IX_Collections_ParentCollectionId",
                table: "Collections");

            migrationBuilder.DropIndex(
                name: "IX_Collections_UserId_ParentCollectionId",
                table: "Collections");

            migrationBuilder.DropColumn(
                name: "ParentCollectionId",
                table: "Collections");
        }
    }
}
