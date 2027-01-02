import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models.entities import PantryItem, Recipe, RecipeIngredient, User
from app.routers import auth as auth_router
from app.routers import recipes as recipes_router
from app.schemas.auth_dto import SyncDataRequest


class TestRecipeHelpers(unittest.TestCase):
    def test_find_pantry_match_avoids_substring_false_positives(self):
        pantry = [PantryItem(user_id=1, name="Рис жасмин", category="grains", quantity=1000, unit="г")]
        self.assertIsNotNone(recipes_router.find_pantry_match(pantry, "рис"))
        self.assertIsNotNone(recipes_router.find_pantry_match(pantry, "Рис жасмин"))
        self.assertIsNone(recipes_router.find_pantry_match(pantry, "Ириска"))

    def test_find_pantry_match_uses_token_overlap(self):
        pantry = [PantryItem(user_id=1, name="Молоко 3.2%", category="other", quantity=1, unit="л")]
        self.assertIsNotNone(recipes_router.find_pantry_match(pantry, "молоко"))
        self.assertIsNone(recipes_router.find_pantry_match(pantry, "масло"))

    def test_convert_quantity(self):
        self.assertEqual(recipes_router.convert_quantity(0.5, "кг", "г"), 500)
        self.assertEqual(recipes_router.convert_quantity(500, "мл", "л"), 0.5)
        self.assertEqual(recipes_router.convert_quantity(2, "шт", "шт"), 2)
        self.assertIsNone(recipes_router.convert_quantity(2, "шт", "г"))


class TestRecipesCook(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(bind=self.engine)
        Session = sessionmaker(bind=self.engine)
        self.db = Session()
        self.user = User(id=1, username="cook_user", hashed_password="x")
        self.db.add(self.user)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def _make_recipe(self, name, quantity, unit):
        recipe = Recipe(user_id=self.user.id, title=f"Рецепт {name}")
        recipe.ingredients.append(RecipeIngredient(name=name, quantity=quantity, unit=unit))
        self.db.add(recipe)
        self.db.commit()
        self.db.refresh(recipe)
        return recipe

    def _add_pantry(self, name, quantity, unit):
        item = PantryItem(user_id=self.user.id, name=name, category="other", quantity=quantity, unit=unit)
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)
        return item

    def test_cook_handles_unknown_pantry_quantity_without_crash(self):
        item = self._add_pantry("Фарш говяжий", None, "г")
        recipe = self._make_recipe("Фарш", 500, "г")

        result = recipes_router.cook_recipe(recipe.id, current_user=self.user, db=self.db)

        self.assertEqual(result["status"], "cooked")
        self.assertEqual(result["deducted_ingredients"], [])
        self.assertEqual(result["skipped_ingredients"][0]["reason"], "unknown_quantity")
        self.db.refresh(item)
        self.assertIsNone(item.quantity)

    def test_cook_converts_units_and_deducts(self):
        item = self._add_pantry("Молоко", 1, "л")
        recipe = self._make_recipe("молоко", 500, "мл")

        result = recipes_router.cook_recipe(recipe.id, current_user=self.user, db=self.db)

        self.assertEqual(len(result["deducted_ingredients"]), 1)
        self.assertEqual(result["skipped_ingredients"], [])
        self.db.refresh(item)
        self.assertAlmostEqual(item.quantity, 0.5)

    def test_cook_skips_when_not_enough_or_unit_mismatch(self):
        item = self._add_pantry("Сахар", 200, "г")
        recipe = self._make_recipe("сахар", 500, "г")
        result = recipes_router.cook_recipe(recipe.id, current_user=self.user, db=self.db)
        self.assertEqual(result["skipped_ingredients"][0]["reason"], "not_enough")
        self.db.refresh(item)
        self.assertAlmostEqual(item.quantity, 200)

        unit_item = self._add_pantry("Яйца", 5, "шт")
        unit_recipe = self._make_recipe("яйца", 100, "г")
        result = recipes_router.cook_recipe(unit_recipe.id, current_user=self.user, db=self.db)
        self.assertEqual(result["skipped_ingredients"][0]["reason"], "unit_mismatch")
        self.db.refresh(unit_item)
        self.assertAlmostEqual(unit_item.quantity, 5)

    def test_evaluate_uses_unit_conversion(self):
        self._add_pantry("Молоко", 1, "л")
        recipe = self._make_recipe("молоко", 500, "мл")
        self.db.refresh(recipe)
        ev = recipes_router.evaluate_recipe(recipe, self.db.query(PantryItem).filter_by(user_id=1).all())
        self.assertTrue(ev["can_cook"])


class TestSyncFavoritesIsolation(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(bind=self.engine)
        Session = sessionmaker(bind=self.engine)
        self.db = Session()
        self.owner = User(id=1, username="owner", hashed_password="x")
        self.attacker = User(id=2, username="attacker", hashed_password="x")
        self.db.add_all([self.owner, self.attacker])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_sync_cannot_favorite_foreign_recipe(self):
        recipe = Recipe(user_id=self.owner.id, title="Чужой рецепт")
        self.db.add(recipe)
        self.db.commit()
        self.db.refresh(recipe)

        payload = SyncDataRequest(favorite_recipe_ids=[recipe.id])
        result = auth_router.sync_guest_data(payload, current_user=self.attacker, db=self.db)

        self.assertEqual(result.synced_favorites_count, 0)
        self.db.refresh(recipe)
        self.assertFalse(recipe.is_favorite)

    def test_sync_favorites_own_recipe(self):
        recipe = Recipe(user_id=self.owner.id, title="Свой рецепт")
        self.db.add(recipe)
        self.db.commit()
        self.db.refresh(recipe)

        payload = SyncDataRequest(favorite_recipe_ids=[recipe.id])
        result = auth_router.sync_guest_data(payload, current_user=self.owner, db=self.db)

        self.assertEqual(result.synced_favorites_count, 1)
        self.db.refresh(recipe)
        self.assertTrue(recipe.is_favorite)


if __name__ == "__main__":
    unittest.main()
